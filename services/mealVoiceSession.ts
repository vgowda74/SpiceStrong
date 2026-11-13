import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase';
import type { MediaStream, RTCPeerConnection } from 'react-native-webrtc';

export type VoicePhase = 'connecting' | 'listening' | 'thinking';

/** Only an explicit stop commits speech. Cancelling discards the note. */
export function takeMealNote(signal: AbortSignal, stopSignal: AbortSignal, onPhase: (phase: VoicePhase) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    let peer: RTCPeerConnection | undefined;
    let stream: MediaStream | undefined;
    let channel: ReturnType<RTCPeerConnection['createDataChannel']> | undefined;
    let finished = false;
    let listening = false;
    const connection = new AbortController();
    const cancel = () => finish(undefined, 'Voice note cancelled.');
    let timeout = setTimeout(() => finish(undefined, 'Could not connect voice. Please try again.'), 30000);
    const stopRecording = () => {
      if (finished) return;
      if (!listening) { finish(undefined, 'Recording has not started yet.'); return; }
      mic(false);
      stream?.getAudioTracks().forEach(track => track.stop());
      onPhase('thinking');
      timeout = setTimeout(() => finish(undefined, 'Could not finish the voice note. Please try again.'), 30000);
      try { channel!.send(JSON.stringify({ type: 'input_audio_buffer.commit' })); }
      catch { finish(); }
    };
    function finish(note?: string, message?: string) {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      stopSignal.removeEventListener('abort', stopRecording);
      connection.abort();
      stream?.getTracks().forEach(track => track.stop());
      channel?.close();
      peer?.close();
      stream?.release();
      if (note) resolve(note);
      else reject(new Error(message || 'Voice stopped. Try again or type your note.'));
    }
    const mic = (enabled: boolean) => {
      listening = enabled;
      stream?.getAudioTracks().forEach(track => { track.enabled = enabled; });
    };
    const connect = async () => {
      const { data } = await supabase.auth.getSession();
      if (finished) return;
      if (!data.session) throw new Error('Sign in to use voice notes.');
      let rtc: typeof import('react-native-webrtc');
      try { rtc = require('react-native-webrtc'); }
      catch { throw new Error('Live voice needs an updated app build. You can type your note.'); }
      const media = await rtc.mediaDevices.getUserMedia({ audio: true, video: false });
      if (finished) { media.release(); return; }
      stream = media;
      mic(false);
      peer = new rtc.RTCPeerConnection({});
      media.getAudioTracks().forEach(track => peer!.addTrack(track, media));
      channel = peer.createDataChannel('oai-events');
      channel.addEventListener('open', () => {
        if (!finished) channel!.send(JSON.stringify({ type: 'session.update', session: {
          type: 'realtime', audio: { input: { turn_detection: null } },
        } }));
      });
      channel.addEventListener('error', () => finish());
      channel.addEventListener('close', () => finish());
      peer.addEventListener('connectionstatechange', () => {
        if (peer?.connectionState === 'failed' || peer?.connectionState === 'closed') finish();
      });
      channel.addEventListener('message', event => {
        if (finished || typeof event.data !== 'string') return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'session.updated' && !listening && !stopSignal.aborted) {
            channel!.send(JSON.stringify({ type: 'input_audio_buffer.clear' }));
            clearTimeout(timeout);
            mic(true);
            onPhase('listening');
          } else if (msg.type === 'input_audio_buffer.committed' && stopSignal.aborted) {
            channel!.send(JSON.stringify({ type: 'response.create', response: {
              tool_choice: { type: 'function', name: 'finish_note' },
            } }));
          } else if (msg.type === 'response.done') {
            if (msg.response?.status !== 'completed') { finish(); return; }
            const output = Array.isArray(msg.response.output) ? msg.response.output : [];
            const call = output.find((item: { type: string; name?: string }) => item.type === 'function_call' && item.name === 'finish_note');
            if (call) {
              const { note } = JSON.parse(call.arguments);
              if (typeof note !== 'string' || !note.trim() || note.length > 2500) { finish(); return; }
              finish(note.trim());
            } else finish();
          } else if (msg.type === 'error') finish();
        } catch { finish(); }
      });
      const offer = await peer.createOffer();
      if (finished) return;
      await peer.setLocalDescription(offer);
      if (finished) return;
      const response = await fetch(`${SUPABASE_URL}/functions/v1/meal-voice-session`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${data.session.access_token}` }, signal: connection.signal,
        body: JSON.stringify({ sdp: offer.sdp }),
      });
      if (finished) return;
      if (!response.ok) throw new Error('Live voice is unavailable. Try again or type your note.');
      const { sdp } = await response.json();
      if (finished) return;
      if (typeof sdp !== 'string' || !sdp.startsWith('v=0')) throw new Error('Could not connect voice. Please try again.');
      await peer.setRemoteDescription({ type: 'answer', sdp });
    };
    signal.addEventListener('abort', cancel, { once: true });
    stopSignal.addEventListener('abort', stopRecording, { once: true });
    if (signal.aborted || stopSignal.aborted) { cancel(); return; }
    void connect().catch(error => finish(undefined, /permission|denied|NotAllowed/i.test(String(error))
      ? 'Allow microphone access to speak, or type your note.' : error instanceof Error ? error.message : undefined));
  });
}
