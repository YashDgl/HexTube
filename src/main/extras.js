'use strict';

const { net } = require('electron');
const crypto = require('node:crypto');

const cache = new Map();
const TTL = 10 * 60 * 1000;
const MAX_CACHE = 300;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validVideoId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id);
}

function cacheGet(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.time > TTL) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function cacheSet(key, value) {
  if (cache.size >= MAX_CACHE) {
    const first = cache.keys().next().value;
    if (first) cache.delete(first);
  }
  cache.set(key, { time: Date.now(), value });
}

async function fetchJson(url, timeout = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await net.fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'YouTubeDesktop/1.0 (+https://github.com/yt-dlp/yt-dlp)',
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function getSponsorSegments(videoId, categories) {
  if (!validVideoId(videoId)) return [];
  const cats = Array.isArray(categories) && categories.length
    ? categories
    : ['sponsor', 'selfpromo', 'interaction'];
  const key = `sb:${videoId}:${[...cats].sort().join(',')}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  const url = `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}`
    + `&categories=${encodeURIComponent(JSON.stringify(cats))}`
    + `&actionTypes=${encodeURIComponent(JSON.stringify(['skip']))}`;
  const data = await fetchJson(url);
  const segments = Array.isArray(data)
    ? data
      .filter((item) => item && Array.isArray(item.segment) && item.segment.length === 2)
      .map((item) => ({
        start: Number(item.segment[0]),
        end: Number(item.segment[1]),
        category: String(item.category || 'sponsor'),
        uuid: String(item.UUID || ''),
      }))
      .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start)
    : [];
  cacheSet(key, segments);
  return segments;
}

function bestSubmission(items, field) {
  if (!Array.isArray(items)) return null;
  let best = null;
  let score = -Infinity;
  for (const item of items) {
    if (!item || item[field] == null || item[field] === '') continue;
    const votes = Number(item.votes) || 0;
    const value = item.locked ? votes + 1000000 : votes;
    if (value > score) {
      score = value;
      best = item;
    }
  }
  return best;
}

async function getDeArrow(videoId) {
  if (!validVideoId(videoId)) return null;
  const key = `da:${videoId}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  const prefix = crypto.createHash('sha256').update(videoId).digest('hex').slice(0, 4);
  const data = await fetchJson(`https://sponsor.ajay.app/api/branding/${prefix}`);
  const entry = data && isPlainObject(data) ? data[videoId] : null;
  const result = { title: null, thumbnail: null, randomTime: 1, duration: 0 };
  if (entry && typeof entry === 'object') {
    const title = bestSubmission(entry.titles, 'title');
    const thumb = bestSubmission(entry.thumbnails, 'timestamp');
    const duration = Number(entry.videoDuration) || 0;
    const randomTime = Number(entry.randomTime) || 0;
    result.title = title ? String(title.title).slice(0, 300) : null;
    result.thumbnail = thumb ? Number(thumb.timestamp) : null;
    result.duration = duration;
    result.randomTime = duration > 0 && randomTime > 0 ? randomTime * duration : 1;
  }
  cacheSet(key, result);
  return result;
}

async function getDislikes(videoId) {
  if (!validVideoId(videoId)) return null;
  const key = `ryd:${videoId}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  const data = await fetchJson(`https://returnyoutubedislikeapi.com/votes?videoId=${encodeURIComponent(videoId)}`);
  if (!data || typeof data !== 'object') return null;
  const result = {
    likes: Number(data.likes) || 0,
    dislikes: Number(data.dislikes) || 0,
    rating: Number(data.rating) || 0,
    viewCount: Number(data.viewCount) || 0,
  };
  cacheSet(key, result);
  return result;
}

module.exports = { getSponsorSegments, getDeArrow, getDislikes, validVideoId };
