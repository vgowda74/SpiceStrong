import { ENABLE_LEGACY_BODY_SCAN } from '@/src/bodyScan/flowConfig';

const LEGACY_BODY_SCAN_PRIVACY = {
  storage: 'SpiceStrong keeps captured or selected photos and the temporary rotation video on your device and does not save body-scan or progress photos in its database or cloud storage. The rotation video is used only to extract still frames and is deleted after extraction (or when scan files are cleared). Signing out clears the app’s local copies. Device or photo-library backups are controlled by your device settings.',
  processing: 'Live pose tracking runs on your iPhone. When you choose Analyze, copies of your front photo and still frames sampled from the guided turn (or your front and side photos in the fallback flow), together with available age, gender, height, and weight, are sent over HTTPS through our backend to OpenAI for AI analysis. The images therefore leave your device for processing; the rotation video itself is not uploaded.',
  retention: 'OpenAI API data is not used for model training by default. We request no saved response storage, but that is not zero data retention. Abuse-monitoring logs may include inputs and outputs and are normally kept for up to 30 days; legal or safety exceptions can require longer retention, including some image-review cases. We have not confirmed zero-data-retention controls for this account. Immediate deletion is not guaranteed.',
  choice: 'AI body-scan results are estimates, not medical advice. You can decline and leave without submitting photos. Accepting permits the processing described here; photos and sampled scan frames are sent only when you tap Analyze.',
  providerPolicy: 'https://developers.openai.com/api/docs/guides/your-data',
  providerPolicyLabel: 'Read OpenAI’s API data controls',
};

export function getBodyScanPrivacy(automaticAnalysis: boolean) {
  if (!automaticAnalysis) return LEGACY_BODY_SCAN_PRIVACY;
  return {
    ...LEGACY_BODY_SCAN_PRIVACY,
    storage: 'SpiceStrong keeps captured body-scan photos on your device and does not save those photos in its database or cloud storage. Your scan date and estimated result are saved in your account history. Signing out clears the app’s local photo copies. Device backups are controlled by your device settings.',
    processing: 'Live pose tracking runs on your iPhone. After you accept these terms and start the scan, your front photo is sent first over HTTPS through our backend to OpenAI to check clothing, outline, posture and framing before the other three photos. That first check uses only the front photo, without your profile information. Once all four photos are captured, copies of your front, both side and back photos are automatically sent to OpenAI for AI analysis, together with available age, gender, height and weight. The photos leave your device for processing. There is no additional Analyze step.',
    choice: 'AI body-scan results are estimates, not medical advice. You can decline and leave without submitting photos. Accepting and starting the scan permits the front-photo quality check immediately after that photo is captured, followed by automatic four-photo analysis. To cancel without sending any photos, leave before the first photo is captured. Cancelling later stops remaining capture and submissions but cannot recall photos already submitted for processing.',
  };
}

export const BODY_SCAN_PRIVACY = getBodyScanPrivacy(!ENABLE_LEGACY_BODY_SCAN);
