# Servidor de sincronização do Vivaro (Cloudflare)

O servidor só guarda blocos **cifrados** pelos dispositivos (AES-GCM, chave que nunca sai do telemóvel/computador).
Não consegue ler tarefas, finanças nem saúde. Vê apenas: identificadores opacos, datas de alteração e tamanhos.

## Publicar (uma vez)
1. Crie conta gratuita em cloudflare.com.
2. Copie o **Account ID** (página inicial do painel, coluna da direita).
3. Crie um **API Token**: My Profile → API Tokens → Create Token → modelo «Edit Cloudflare Workers».
4. No GitHub (repositório) → Settings → Secrets and variables → Actions → New repository secret:
   - `CLOUDFLARE_API_TOKEN` = o token
   - `CLOUDFLARE_ACCOUNT_ID` = o Account ID
5. GitHub → Actions → «Publicar servidor de sincronização (Cloudflare)» → Run workflow.
6. No Summary da execução aparece o endereço `https://vivaro-sync.<algo>.workers.dev`.

## Usar
- No telemóvel e no computador: Minha conta → Sincronização → escreva esse endereço → «Ligar ao telemóvel» (computador) / «Ler QR» (telemóvel).
- Opcional: variável de repositório `SYNC_URL` com o endereço (vem pré-preenchido no APK).

## Limites e segurança
- Item até ~256 KB cifrado; 50 000 itens por sala; anexos/fotos grandes não sincronizam.
- QR e código expiram em 3 minutos; o telemóvel só autoriza depois de confirmar o código de 6 dígitos.
- «Terminar em todos» apaga a sala no servidor; os dados ficam em cada dispositivo.
- Não há limite de pedidos por IP nesta versão (a Cloudflare tem proteção básica). Para uso público, ativar regras de «Rate limiting» no painel.
