import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase';
import type { MediaStream, RTCPeerConnection } from 'react-native-webrtc';

export type VoicePhase = 'connecting' | 'listening' | 'thinking' | 'question' | 'answer';

const REPLY_PLAYBACK_GAIN = 1.2;

/** One utterance, plus at most one spoken clarification. Closing releases the microphone. */
export function takeMealNote(signal: AbortSignal, onPhase: (phase: VoicePhase, question?: string) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    let peer: RTCPeerConnection | undefined;
    let stream: MediaStream | undefined;
    let channel: ReturnType<RTCPeerConnection['createDataChannel']> | undefined;
    let finished = false;
    let listening = false;
    let turns = 0;
    let questionDone = false;
    let playbackDone = false;
    let question = '';
    const connection = new AbortController();
    const cancel = () => finish(undefined, 'Voice note cancelled.');
    const timeout = setTimeout(() => finish(undefined, 'Voice note timed out. Try again or type your note.'), 90000);
    function finish(note?: string, message?: string) {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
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
    // response.done means generation finished. Wait for the spoken question to finish playing too.
    const listenForAnswer = () => {
      if (turns === 1 && questionDone && playbackDone && !listening) {
        mic(true);
        onPhase('answer', question);
      }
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
      peer.addEventListener('track', ({ track }) => {
        if (!finished && track?.kind === 'audio') track._setVolume(REPLY_PLAYBACK_GAIN);
      });
      media.getAudioTracks().forEach(track => peer!.addTrack(track, media));
      channel = peer.createDataChannel('oai-events');
      channel.addEventListener('open', () => { if (!finished) { mic(true); onPhase('listening'); } });
      channel.addEventListener('error', () => finish());
      channel.addEventListener('close', () => finish());
      peer.addEventListener('connectionstatechange', () => {
        if (peer?.connectionState === 'failed' || peer?.connectionState === 'closed') finish();
      });
      channel.addEventListener('message', event => {
        if (finished || typeof event.data !== 'string') return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'input_audio_buffer.committed' && listening && turns < 2) {
            mic(false);
            turns++;
            onPhase('thinking');
            const mustFinish = turns === 2;
            channel!.send(JSON.stringify({ type: 'response.create', response: {
              tool_choice: mustFinish ? { type: 'function', name: 'finish_note' } : 'auto',
            } }));
          } else if (msg.type === 'output_audio_buffer.started') {
            onPhase('question');
          } else if (msg.type === 'response.output_audio_transcript.done') {
            question = String(msg.transcript || '');
            onPhase('question', question);
          } else if (msg.type === 'output_audio_buffer.stopped') {
            playbackDone = true;
            listenForAnswer();
          } else if (msg.type === 'response.done') {
            if (msg.response?.status !== 'completed') { finish(); return; }
            const output = Array.isArray(msg.response.output) ? msg.response.output : [];
            const call = output.find((item: { type: string; name?: string }) => item.type === 'function_call' && item.name === 'finish_note');
            if (call) {
              const { note } = JSON.parse(call.arguments);
              if (typeof note !== 'string' || !note.trim() || note.length > 2500) { finish(); return; }
              finish(note.trim());
            } else if (turns === 1 && output.some((item: { type: string }) => item.type === 'message')) {
              questionDone = true;
              onPhase('question', question);
              listenForAnswer();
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
    if (signal.aborted) { cancel(); return; }
    void connect().catch(error => finish(undefined, /permission|denied|NotAllowed/i.test(String(error))
      ? 'Allow microphone access to speak, or type your note.' : error instanceof Error ? error.message : undefined));
  });
}
