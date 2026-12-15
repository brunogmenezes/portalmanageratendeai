<?php
/**
 * manager_client.php
 * Cliente PHP leve (cURL) para conectar sistemas clientes (ex: AtendeAí) ao Portal Manager.
 * Suporta consulta de licença com cache local, geração/consulta de Pix e Chat de Suporte.
 */

class PortalManagerClient
{
    private string $baseUrl;
    private string $apiKey;
    private int $cacheTtl;

    public function __construct(?string $baseUrl = null, ?string $apiKey = null, int $cacheTtl = 120)
    {
        $url = $baseUrl ?? (defined('MANAGER_API_URL') ? MANAGER_API_URL : '');
        $key = $apiKey ?? (defined('MANAGER_API_KEY') ? MANAGER_API_KEY : '');
        $this->baseUrl  = rtrim(trim($url), '/');
        $this->apiKey   = trim($key);
        $this->cacheTtl = max(0, $cacheTtl);
    }

    public function estaConfigurado(): bool
    {
        return $this->baseUrl !== '' && $this->apiKey !== '' && strpos($this->apiKey, 'COLE_AQUI') === false;
    }

    /**
     * Consulta o status da licença no Portal Manager (com cache local em arquivo).
     */
    public function consultarLicenca(bool $ignorarCache = false): array
    {
        $cacheFile = sys_get_temp_dir() . '/pm_licenca_' . md5($this->baseUrl . '|' . $this->apiKey) . '.json';

        if (!$ignorarCache && $this->cacheTtl > 0 && file_exists($cacheFile)) {
            $age = time() - (int)filemtime($cacheFile);
            if ($age <= $this->cacheTtl) {
                $cached = json_decode((string)file_get_contents($cacheFile), true);
                if (is_array($cached) && !empty($cached['ok'])) {
                    return $cached;
                }
            }
        }

        try {
            $res = $this->requestJson('GET', '/api/v1/licenca');
            if (!empty($res['ok'])) {
                @file_put_contents($cacheFile, json_encode($res, JSON_UNESCAPED_UNICODE));
            }
            return $res;
        } catch (Throwable $e) {
            // Fallback para último cache válido em caso de queda temporária de rede
            if (file_exists($cacheFile)) {
                $cached = json_decode((string)file_get_contents($cacheFile), true);
                if (is_array($cached) && !empty($cached['ok'])) {
                    $cached['cache_fallback'] = true;
                    return $cached;
                }
            }
            return ['ok' => false, 'erro' => $e->getMessage()];
        }
    }

    public function listarPagamentos(): array
    {
        return $this->requestJson('GET', '/api/v1/pagamentos');
    }

    public function gerarPix(bool $forcarNovo = false): array
    {
        return $this->requestJson('POST', '/api/v1/pagamentos/pix', ['forcar_novo' => $forcarNovo]);
    }

    public function consultarPix(string $txid): array
    {
        return $this->requestJson('GET', '/api/v1/pagamentos/pix/' . rawurlencode($txid));
    }

    public function listarConversasSuporte(): array
    {
        return $this->requestJson('GET', '/api/v1/suporte/conversas');
    }

    public function criarConversaSuporte(string $assunto, string $mensagem, string $usuarioNome, ?string $usuarioEmail = null): array
    {
        return $this->requestJson('POST', '/api/v1/suporte/conversas', [
            'assunto'       => $assunto,
            'mensagem'      => $mensagem,
            'usuario_nome'  => $usuarioNome,
            'usuario_email' => $usuarioEmail,
        ]);
    }

    public function listarMensagensSuporte(int $conversaId): array
    {
        return $this->requestJson('GET', '/api/v1/suporte/mensagens?conversa_id=' . $conversaId);
    }

    public function enviarMensagemSuporte(int $conversaId, string $conteudo, string $usuarioNome, ?array $arquivoUpload = null): array
    {
        if ($arquivoUpload && !empty($arquivoUpload['tmp_name']) && is_uploaded_file($arquivoUpload['tmp_name'])) {
            $ch = curl_init($this->baseUrl . '/api/v1/suporte/mensagens');
            $cfile = new CURLFile(
                $arquivoUpload['tmp_name'],
                $arquivoUpload['type'] ?: 'application/octet-stream',
                $arquivoUpload['name'] ?: 'anexo.png'
            );
            $postFields = [
                'conversa_id'  => (string)$conversaId,
                'conteudo'     => $conteudo,
                'usuario_nome' => $usuarioNome,
                'anexo'        => $cfile,
            ];
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_POST           => true,
                CURLOPT_POSTFIELDS     => $postFields,
                CURLOPT_HTTPHEADER     => ['X-API-Key: ' . $this->apiKey],
                CURLOPT_CONNECTTIMEOUT => 10,
                CURLOPT_TIMEOUT        => 25,
            ]);
            $raw = curl_exec($ch);
            $err = curl_error($ch);
            curl_close($ch);
            if ($err) {
                throw new RuntimeException('Erro ao enviar anexo ao suporte: ' . $err);
            }
            $decoded = json_decode((string)$raw, true);
            return is_array($decoded) ? $decoded : ['ok' => false, 'erro' => 'Resposta inválida do Portal Manager.'];
        }

        return $this->requestJson('POST', '/api/v1/suporte/mensagens', [
            'conversa_id'  => $conversaId,
            'conteudo'     => $conteudo,
            'usuario_nome' => $usuarioNome,
        ]);
    }

    private function requestJson(string $method, string $path, ?array $body = null): array
    {
        if (!$this->estaConfigurado()) {
            throw new RuntimeException('Portal Manager não configurado (defina MANAGER_API_URL e MANAGER_API_KEY).');
        }

        $ch = curl_init($this->baseUrl . $path);
        $headers = [
            'X-API-Key: ' . $this->apiKey,
            'Accept: application/json',
        ];
        $options = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CUSTOMREQUEST  => strtoupper($method),
            CURLOPT_CONNECTTIMEOUT => 8,
            CURLOPT_TIMEOUT        => 20,
        ];

        if ($body !== null) {
            $headers[] = 'Content-Type: application/json';
            $options[CURLOPT_POSTFIELDS] = json_encode($body, JSON_UNESCAPED_UNICODE);
        }

        $options[CURLOPT_HTTPHEADER] = $headers;
        curl_setopt_array($ch, $options);

        $raw = curl_exec($ch);
        $err = curl_error($ch);
        $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($err) {
            throw new RuntimeException('Falha ao conectar ao Portal Manager: ' . $err);
        }

        $decoded = json_decode((string)$raw, true);
        if (!is_array($decoded)) {
            throw new RuntimeException('Resposta inválida do Portal Manager (HTTP ' . $httpCode . ').');
        }

        return $decoded;
    }
}
