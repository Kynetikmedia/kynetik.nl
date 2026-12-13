<?php
/**
 * Kynetik HYROX-aanvraag.
 *
 * POST api/hyrox.php  {naam, email, telefoon?, event, datum?, categorie?, wave?, muziek, nummer?, bericht?, akkoord: true}
 *
 * Stuurt een mail naar info@kynetik.nl (Reply-To = de aanvrager) en bewaart elke aanvraag
 * ook in ../../kynetik-data/hyrox-aanvragen.csv (BUITEN de websitemap), zodat er niets
 * kwijtraakt als het versturen van de mail mislukt.
 */

declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const TO_EMAIL     = 'info@kynetik.nl';
const FROM_EMAIL   = 'no-reply@kynetik.nl';   // moet een adres op het eigen domein zijn, anders weigert de mailserver
const RATE_SECONDS = 30;

function fail(int $code, string $msg): void {
    http_response_code($code);
    echo json_encode(['ok' => false, 'error' => $msg]);
    exit;
}
// Haalt regeleinden weg (voorkomt header-injectie) en kapt af.
function clean(mixed $v, int $max): string {
    $s = trim(preg_replace('/[\r\n\t]+/u', ' ', (string) $v));
    return mb_substr($s, 0, $max);
}
// Voor het bericht mogen regeleinden blijven.
function cleanText(mixed $v, int $max): string {
    $s = trim(str_replace(["\r\n", "\r"], "\n", (string) $v));
    $s = preg_replace('/[^\P{C}\n]+/u', '', $s) ?? '';
    return mb_substr($s, 0, $max);
}
function csvSafe(string $v): string {
    return preg_match('/^[=+\-@\t\r]/', $v) ? "'" . $v : $v;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') fail(405, 'Niet toegestaan');

$in = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($in)) fail(400, 'Ongeldige invoer');

// Honeypot: bots vullen dit veld in. Doen alsof het gelukt is.
if (!empty($in['website'])) { echo json_encode(['ok' => true]); exit; }

if (($in['akkoord'] ?? false) !== true) fail(422, 'Vink aan dat we je gegevens mogen gebruiken om te reageren.');

$naam      = clean($in['naam'] ?? '', 100);
$email     = strtolower(clean($in['email'] ?? '', 254));
$telefoon  = clean($in['telefoon'] ?? '', 30);
$event     = clean($in['event'] ?? '', 120);
$datum     = clean($in['datum'] ?? '', 60);
$wave      = clean($in['wave'] ?? '', 60);
$nummer    = clean($in['nummer'] ?? '', 200);
$bericht   = cleanText($in['bericht'] ?? '', 2000);

$categorie = clean($in['categorie'] ?? '', 30);
if (!in_array($categorie, ['Individueel', 'Doubles', 'Relay', 'Weet ik nog niet'], true)) $categorie = '';
$muziek = clean($in['muziek'] ?? '', 30);
if (!in_array($muziek, ['Eigen nummer', 'Meedenken', 'Vrije invulling'], true)) fail(422, 'Kies een muziekoptie.');

if ($naam === '') fail(422, 'Vul je naam in.');
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail(422, 'Dat mailadres klopt niet helemaal.');
if ($event === '') fail(422, 'Vul in om welke HYROX-race het gaat.');
if ($muziek === 'Eigen nummer' && $nummer === '') fail(422, 'Geef het nummer door dat je wilt. Dat moet vooraf.');
if ($muziek === 'Vrije invulling') $nummer = '';

// Opslag + rate limit (IP alleen gehasht)
$dataDir = dirname(__DIR__, 2) . '/kynetik-data';
if (!is_dir($dataDir) && !@mkdir($dataDir, 0750, true)) fail(500, 'Opslag niet beschikbaar.');
$secretFile = $dataDir . '/secret.key';
if (!is_file($secretFile)) {
    file_put_contents($secretFile, bin2hex(random_bytes(32)), LOCK_EX);
    @chmod($secretFile, 0600);
}
$secret   = trim((string) file_get_contents($secretFile));
$ipHash   = hash_hmac('sha256', $_SERVER['REMOTE_ADDR'] ?? '', $secret);
$rateFile = $dataDir . '/rate-hyrox.json';
$now  = time();
$rate = is_file($rateFile) ? (json_decode((string) file_get_contents($rateFile), true) ?: []) : [];
$rate = array_filter($rate, fn($t) => $now - $t < 3600);
if (isset($rate[$ipHash]) && $now - $rate[$ipHash] < RATE_SECONDS) fail(429, 'Even rustig aan, probeer het zo opnieuw.');
$rate[$ipHash] = $now;
file_put_contents($rateFile, json_encode($rate), LOCK_EX);

// Altijd eerst bewaren
$file  = $dataDir . '/hyrox-aanvragen.csv';
$isNew = !is_file($file) || filesize($file) === 0;
$fh = fopen($file, 'ab');
if ($fh && flock($fh, LOCK_EX)) {
    if ($isNew) fputcsv($fh, ['ontvangen', 'naam', 'email', 'telefoon', 'race', 'datum', 'deelname', 'wave', 'muziek', 'nummer_of_sfeer', 'bericht'], ';', '"', '');
    fputcsv($fh, [date('Y-m-d H:i'), csvSafe($naam), csvSafe($email), csvSafe($telefoon), csvSafe($event), csvSafe($datum), $categorie, csvSafe($wave), $muziek, csvSafe($nummer), csvSafe(str_replace("\n", ' / ', $bericht))], ';', '"', '');
    fflush($fh);
    flock($fh, LOCK_UN);
}
if ($fh) fclose($fh);

// Mail naar Kynetik
$muziekTekst = $muziek === 'Eigen nummer' ? 'Eigen nummer' : ($muziek === 'Meedenken' ? 'Wil dat Kynetik meedenkt' : 'Vrije invulling (Kynetik kiest)');
$lines = [
    'Nieuwe HYROX-aanvraag via kynetik.nl',
    '',
    'Naam:      ' . $naam,
    'E-mail:    ' . $email,
    'Telefoon:  ' . ($telefoon ?: '-'),
    '',
    'Race:      ' . $event,
    'Datum:     ' . ($datum ?: '-'),
    'Deelname:  ' . ($categorie ?: '-'),
    'Wave/tijd: ' . ($wave ?: '-'),
    '',
    'Muziek:    ' . $muziekTekst,
    ($muziek === 'Meedenken' ? 'Sfeer:     ' : 'Nummer:    ') . ($nummer ?: '-'),
    '',
    'Bericht:',
    $bericht ?: '-',
    '',
    'Pakket: HYROX-film, EUR 175 excl. btw (volledige edit, 1 revisiemoment, foto\'s). Muziek ligt vast voor de montage.',
];
$headers = [
    'From: Kynetik website <' . FROM_EMAIL . '>',
    'Reply-To: ' . str_replace(['<', '>', '"', ','], '', $naam) . ' <' . $email . '>',
    'Content-Type: text/plain; charset=UTF-8',
    'X-Mailer: kynetik.nl',
];
$subject = '=?UTF-8?B?' . base64_encode('HYROX-aanvraag: ' . $naam . ' (' . $event . ')') . '?=';
$sent = @mail(TO_EMAIL, $subject, implode("\r\n", $lines), implode("\r\n", $headers), '-f' . FROM_EMAIL);

// De aanvraag is in elk geval bewaard; meld alleen een fout als ook de mail mislukte.
if (!$sent) fail(502, 'Het versturen lukte niet.');

echo json_encode(['ok' => true]);
