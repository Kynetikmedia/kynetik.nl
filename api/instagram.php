<?php
/**
 * Kynetik: laatste posts van @kynetik.media voor de homepage.
 *
 * GET api/instagram.php  ->  {ok: true, posts: [{id, type, image, link, caption, date}]}
 *
 * Werkt met de Instagram API with Instagram Login (graph.instagram.com).
 * Het token staat BUITEN de websitemap, in ../../kynetik-data/instagram-token.txt
 * (één regel, alleen het long-lived token). Zie docs/instagram-feed.md.
 *
 * - Posts worden een uur bewaard in ../../kynetik-data/instagram-cache.json,
 *   zodat de site snel blijft en we ruim binnen de limieten van Instagram blijven.
 * - Het token verloopt na 60 dagen. Dit script ververst het vanzelf zodra het
 *   ouder is dan 7 dagen, dus zolang de site bezocht wordt blijft het geldig.
 * - Gaat er iets mis, dan krijgt de pagina de laatste goede cache of een lege lijst
 *   en toont ze een link naar het profiel.
 */

declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

const DATA_DIR      = __DIR__ . '/../../kynetik-data';
const TOKEN_FILE    = DATA_DIR . '/instagram-token.txt';
const CACHE_FILE    = DATA_DIR . '/instagram-cache.json';
const CACHE_SECONDS = 3600;          // 1 uur
const REFRESH_AFTER = 7 * 86400;     // token verversen na 7 dagen
const LIMIT         = 9;

function out(array $posts, int $maxAge = 600): void {
    header('Cache-Control: public, max-age=' . $maxAge);
    echo json_encode(['ok' => true, 'posts' => $posts], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function readCache(): ?array {
    if (!is_file(CACHE_FILE)) return null;
    $c = json_decode((string) file_get_contents(CACHE_FILE), true);
    return is_array($c) && isset($c['posts'], $c['time']) ? $c : null;
}

function httpGet(string $url): ?array {
    $ctx = stream_context_create(['http' => ['timeout' => 6, 'ignore_errors' => true]]);
    $raw = @file_get_contents($url, false, $ctx);
    if ($raw === false) return null;
    $json = json_decode($raw, true);
    return is_array($json) && !isset($json['error']) ? $json : null;
}

$cache = readCache();
if ($cache && time() - $cache['time'] < CACHE_SECONDS) out($cache['posts']);

$token = is_file(TOKEN_FILE) ? trim((string) file_get_contents(TOKEN_FILE)) : '';
if ($token === '') out($cache['posts'] ?? [], 300);

// Long-lived token verversen (blijft dan weer 60 dagen geldig).
if (time() - (int) @filemtime(TOKEN_FILE) > REFRESH_AFTER) {
    $r = httpGet('https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=' . urlencode($token));
    if (!empty($r['access_token'])) {
        $token = $r['access_token'];
        @file_put_contents(TOKEN_FILE, $token, LOCK_EX);
    }
}

$fields = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp';
$res = httpGet('https://graph.instagram.com/me/media?fields=' . $fields . '&limit=' . LIMIT . '&access_token=' . urlencode($token));
if (!$res || !isset($res['data'])) out($cache['posts'] ?? [], 300);

$posts = [];
foreach ($res['data'] as $m) {
    $type  = $m['media_type'] ?? 'IMAGE';
    $image = $type === 'VIDEO' ? ($m['thumbnail_url'] ?? '') : ($m['media_url'] ?? '');
    if ($image === '' || empty($m['permalink'])) continue;
    $caption = trim(preg_replace('/\s+/', ' ', (string) ($m['caption'] ?? '')));
    if (mb_strlen($caption) > 140) $caption = rtrim(mb_substr($caption, 0, 137)) . '…';
    $posts[] = [
        'id'      => (string) $m['id'],
        'type'    => $type === 'VIDEO' ? 'video' : ($type === 'CAROUSEL_ALBUM' ? 'carousel' : 'image'),
        'image'   => $image,
        'link'    => $m['permalink'],
        'caption' => $caption,
        'date'    => $m['timestamp'] ?? '',
    ];
}

if (!is_dir(DATA_DIR)) @mkdir(DATA_DIR, 0750, true);
@file_put_contents(CACHE_FILE, json_encode(['time' => time(), 'posts' => $posts], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), LOCK_EX);
out($posts);
