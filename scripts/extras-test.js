'use strict';

const { app } = require('electron');
const { getDeArrow } = require('../src/main/extras');

app.whenReady().then(async () => {
  const result = {};
  try {
    result.dearrow = await getDeArrow('jNQXAC9IVRw');
    result.cached = await getDeArrow('jNQXAC9IVRw');
    result.invalid = await getDeArrow('bad');
  } catch (err) {
    result.error = err && err.stack ? err.stack : String(err);
  }
  console.log('EXTRAS_TEST ' + JSON.stringify(result));
  setTimeout(() => app.quit(), 100);
});
