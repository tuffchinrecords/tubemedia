/* After a refresh wrote a new story, ask the live site to send a background
   alert to the devices that turned alerts on. The site does the sending (and
   skips when the newest story is the one it already announced), so this script
   is only the nudge. Skips quietly when PUSH_SEND_KEY is not set. */
const key = process.env.PUSH_SEND_KEY || '';
const base = (process.env.SITE_URL || 'https://youtubemedia.com').replace(/\/+$/, '');

if (!key) {
  console.log('[push] PUSH_SEND_KEY is not set — no background alert sent');
} else {
  try {
    const res = await fetch(base + '/api/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-push-key': key },
      body: JSON.stringify({ notify: true })
    });
    const text = await res.text();
    console.log('[push] notify: HTTP ' + res.status + ' ' + text.slice(0, 160));
  } catch (err) {
    console.log('[push] notify failed: ' + err.message);
  }
}
