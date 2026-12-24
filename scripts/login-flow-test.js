'use strict';

// End-to-end mechanics test: launch the real sign-in browser, seed fake auth
// cookies over CDP, let the helper detect/import them, and verify the app
// session. Real Google authentication is not involved.
process.env.YT_LOGIN_DEBUG = '1';

const { app, session } = require('electron');
const { beginBrowserSignIn } = require('../src/main/browser-login');

app.whenReady().then(async () => {
  const partition = 'persist:login-flow-test';
  const ses = session.fromPartition(partition);
  const now = Math.floor(Date.now() / 1000);
  try {
    const result = await beginBrowserSignIn(
      'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2F',
      ses,
      {
        __testCookies: [
          { name: 'SAPISID', value: 'FAKE_SAPISID', domain: '.youtube.com', path: '/', secure: true, httpOnly: true, sameSite: 'None', expires: now + 3600 },
          { name: 'LOGIN_INFO', value: 'FAKE_LOGIN_INFO', domain: '.youtube.com', path: '/', secure: true, httpOnly: true, sameSite: 'None', expires: now + 3600 },
          { name: 'YTD_FLOW_TEST', value: '1', domain: '.youtube.com', path: '/', secure: true, httpOnly: false, sameSite: 'Lax', expires: now + 3600 },
        ],
      }
    );
    console.log('FLOW_RESULT ' + JSON.stringify(result));
    const cookies = await ses.cookies.get({ domain: 'youtube.com' });
    console.log('FLOW_COOKIES ' + JSON.stringify(cookies.map((c) => ({ name: c.name, value: c.value, domain: c.domain }))));
  } catch (err) {
    console.error('FLOW_ERROR', err && err.stack ? err.stack : err);
  } finally {
    setTimeout(() => app.quit(), 500);
  }
});
