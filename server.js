'use strict';

const express = require('express');
const path = require('node:path');
const http = require('node:http');

const app = express();
const server = http.createServer(app);

app.use(express.static(path.join(__dirname, 'src', 'renderer')));
app.use('/preload', express.static(path.join(__dirname, 'src', 'preload')));

app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>YouTube Premium Web</title>
  <style>
    body, html { margin: 0; padding: 0; width: 100%; height: 100%; background: #0f0f0f; font-family: Roboto, Arial, sans-serif; overflow: hidden; display: flex; flex-direction: column; }
    header { height: 48px; background: #0f0f0f; border-bottom: 1px solid #272727; display: flex; align-items: center; padding: 0 16px; gap: 16px; color: #fff; }
    .logo { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 16px; text-decoration: none; color: #fff; }
    .logo rect { fill: #ff0033; }
    .tag { background: #272727; padding: 2px 8px; border-radius: 4px; font-size: 11px; color: #3ea6ff; letter-spacing: 0.5px; }
    iframe { flex: 1; border: none; width: 100%; height: calc(100vh - 48px); background: #0f0f0f; }
  </style>
</head>
<body>
  <header>
    <a class="logo" href="https://www.youtube.com" target="ytframe">
      <svg width="24" height="17" viewBox="0 0 30 21">
        <rect width="30" height="21" rx="6.2" fill="#ff0033"/>
        <path d="M12.1 6.2 20.1 10.5l-8 4.3z" fill="#fff"/>
      </svg>
      YouTube <span class="tag">Premium</span>
    </a>
  </header>
  <iframe name="ytframe" src="https://www.youtube.com" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>
</body>
</html>`);
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n========================================`);
  console.log(` YouTube Premium Web Server is running!`);
  console.log(` Open your browser and go to:`);
  console.log(` http://localhost:${PORT}`);
  console.log(`========================================\n`);
});
