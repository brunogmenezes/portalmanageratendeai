<?php
/**
 * endpoint_suporte_manager.php
 * Proxy PHP interno para o widget de Chat de Suporte (mantém a MANAGER_API_KEY protegida no backend).
 * Copie para a raiz do seu sistema PHP (ex: /var/www/html/atendeai/endpoint_suporte_manager.php).
 */

header('Content-Type: application/json; charset=utf-8');

if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

if (empty($_SESSION['loggedin'])) {
    http_response_code(401);
    echo json_encode(['ok' => false, 'erro' => 'Sessão expirada. Faça login novamente.']);
    exit;
}

if (file_exists(__DIR__ . '/config_manager.php')) {
    require_once __DIR__ . '/config_manager.php';
}
require_once __DIR__ . '/manager_client.php';

$client = new PortalManagerClient();
if (!$client->estaConfigurado()) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'erro' => 'Integração com o Portal Manager não configurada.']);
    exit;
}

$acao = $_POST['acao'] ?? $_GET['acao'] ?? '';
$usuarioNome = (string)($_SESSION['user_name'] ?? $_SESSION['username'] ?? $_SESSION['nome'] ?? 'Usuário');
$usuarioEmail = isset($_SESSION['user_email']) ? (string)$_SESSION['user_email'] : null;

try {
    switch ($acao) {
        case 'listar_conversas':
            echo json_encode($client->listarConversasSuporte());
            exit;

        case 'criar_conversa': {
            $assunto = trim((string)($_POST['assunto'] ?? 'Suporte'));
            $mensagem = trim((string)($_POST['mensagem'] ?? ''));
            echo json_encode($client->criarConversaSuporte($assunto, $mensagem, $usuarioNome, $usuarioEmail));
            exit;
        }

        case 'listar_mensagens': {
            $conversaId = (int)($_GET['conversa_id'] ?? 0);
            echo json_encode($client->listarMensagensSuporte($conversaId));
            exit;
        }

        case 'enviar_mensagem': {
            $conversaId = (int)($_POST['conversa_id'] ?? 0);
            $conteudo = trim((string)($_POST['conteudo'] ?? ''));
            $arquivo = isset($_FILES['anexo']) && ($_FILES['anexo']['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_OK
                ? $_FILES['anexo']
                : null;
            echo json_encode($client->enviarMensagemSuporte($conversaId, $conteudo, $usuarioNome, $arquivo));
            exit;
        }

        default:
            http_response_code(400);
            echo json_encode(['ok' => false, 'erro' => 'Ação inválida.']);
            exit;
    }
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'erro' => $e->getMessage()]);
}
