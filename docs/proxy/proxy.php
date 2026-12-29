<?php
// Proxy do Gemini para alojamento cPanel/PHP (ex.: zellen.pt/vivaro-api/index.php).
// Coloque a chave num ficheiro FORA da pasta pública (ex.: ../gemini.key) ou na variável GEMINI_API_KEY do servidor.
// No Vivaro defina AI_PROXY_URL = https://www.zellen.pt/vivaro-api  (o caminho /v1beta/... é reencaminhado via .htaccess ou ?p=)
$allowed = ['https://www.zellen.pt', 'https://localhost'];
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if (!in_array($origin, $allowed, true)) { http_response_code(403); exit('Forbidden'); }
header("Access-Control-Allow-Origin: $origin"); header('Access-Control-Allow-Headers: Content-Type'); header('Vary: Origin');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
$path = $_GET['p'] ?? parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$path = preg_replace('#^.*?(/v1beta/)#', '/v1beta/', $path);
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !preg_match('#^/v1beta/models/[A-Za-z0-9.\-]+:(generateContent|streamGenerateContent)$#', $path)) { http_response_code(403); exit('Forbidden'); }
$key = getenv('GEMINI_API_KEY') ?: trim(@file_get_contents(__DIR__ . '/../gemini.key'));
$body = file_get_contents('php://input'); if (strlen($body) > 4000000) { http_response_code(413); exit; }
$qs = isset($_GET['alt']) ? 'alt=' . urlencode($_GET['alt']) . '&' : '';
$ch = curl_init("https://generativelanguage.googleapis.com{$path}?{$qs}key={$key}");
curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_HTTPHEADER => ['Content-Type: application/json'], CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 60]);
$out = curl_exec($ch); http_response_code(curl_getinfo($ch, CURLINFO_HTTP_CODE) ?: 502); header('Content-Type: application/json'); echo $out;
