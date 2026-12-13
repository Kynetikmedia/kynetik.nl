<?php
/**
 * Kynetik contactformulier.
 *
 * POST api/contact.php  {naam, bedrijf?, email, telefoon?, onderwerp?, bericht?}
 *
 * Stuurt een mail naar info@kynetik.nl (Reply-To = de afzender) en bewaart elk bericht
 * ook in ../../kynetik-data/contact-berichten.csv (BUITEN de websitemap), zodat er niets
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

$naam      = clean($in['naam'] ?? '', 100);
$bedrijf   = clean($in['bedrijf'] ?? '', 120);
$email     = strtolower(clean($in['email'] ?? '', 254));
$telefoon  = clean($in['telefoon'] ?? '', 30);
$onderwerp = clean($in['onderwerp'] ?? '', 200);
$bericht   = cleanText($in['bericht'] ?? '', 3000);

if ($naam === '') fail(422, 'Vul je naam in.');
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail(422, 'Dat mailadres klopt niet helemaal.');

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
$rateFile = $dataDir . '/rate-contact.json';
$now  = time();
$rate = is_file($rateFile) ? (json_decode((string) file_get_contents($rateFile), true) ?: []) : [];
$rate = array_filter($rate, fn($t) => $now - $t < 3600);
if (isset($rate[$ipHash]) && $now - $rate[$ipHash] < RATE_SECONDS) fail(429, 'Even rustig aan, probeer het zo opnieuw.');
$rate[$ipHash] = $now;
file_put_contents($rateFile, json_encode($rate), LOCK_EX);

// Altijd eerst bewaren
$file  = $dataDir . '/contact-berichten.csv';
$isNew = !is_file($file) || filesize($file) === 0;
$fh = fopen($file, 'ab');
if ($fh && flock($fh, LOCK_EX)) {
    if ($isNew) fputcsv($fh, ['ontvangen', 'naam', 'bedrijf', 'email', 'telefoon', 'onderwerp', 'bericht'], ';', '"', '');
    fputcsv($fh, [date('Y-m-d H:i'), csvSafe($naam), csvSafe($bedrijf), csvSafe($email), csvSafe($telefoon), csvSafe($onderwerp), csvSafe(str_replace("\n", ' / ', $bericht))], ';', '"', '');
    fflush($fh);
    flock($fh, LOCK_UN);
}
if ($fh) fclose($fh);

// Mail naar Kynetik
$lines = [
    'Nieuw bericht via het contactformulier op kynetik.nl',
    '',
    'Naam:      ' . $naam,
    'Bedrijf:   ' . ($bedrijf ?: '-'),
    'E-mail:    ' . $email,
    'Telefoon:  ' . ($telefoon ?: '-'),
    'Onderwerp: ' . ($onderwerp ?: '-'),
    '',
    'Bericht:',
    $bericht ?: '-',
];
$headers = [
    'From: Kynetik website <' . FROM_EMAIL . '>',
    'Reply-To: ' . str_replace(['<', '>', '"', ','], '', $naam) . ' <' . $email . '>',
    'Content-Type: text/plain; charset=UTF-8',
    'X-Mailer: kynetik.nl',
];
$subject = '=?UTF-8?B?' . base64_encode('Contactformulier: ' . $naam . ($bedrijf ? ' (' . $bedrijf . ')' : '')) . '?=';
$sent = @mail(TO_EMAIL, $subject, implode("\r\n", $lines), implode("\r\n", $headers), '-f' . FROM_EMAIL);

// Het bericht is in elk geval bewaard; meld alleen een fout als ook de mail mislukte.
if (!$sent) fail(502, 'Het versturen lukte niet.');

echo json_encode(['ok' => true]);
