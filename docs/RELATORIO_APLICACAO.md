# Relatório Técnico — Nosso Distrito

## 1. Visão Geral

* **Propósito**: Plataforma web de matchmaking intencional em tempo real para participantes do evento **TerritórIA** no **Hub Goiás** (Distrito de Inovação e IA de Goiás / GO.IA). Conecta empreendedores, talentos, pesquisadores, investidores e líderes institucionais/corporativos com base no que buscam, oferecem e no contexto atual.
* **Stack**:
  * **Frontend / Backend**: Next.js `16.5.0` (App Router), React `19.3.1`, TypeScript `5`, Tailwind CSS `4.3.3`, `lucide-react`, `qrcode`, Node `22.x`.
  * **Banco de Dados**: Supabase (PostgreSQL) via `@supabase/supabase-js` (`service_role` server-side).
  * **IA / Validação / Telemetria**: `@google/genai` (`gemini-2.5-flash`), Groq REST API (`qwen/qwen3.8-27b`, `openai/gpt-oss-120b`), `zod`, `@vercel/functions`.
* **Estrutura de pastas**:
  * `src/app/` — Páginas (`/`, `/matches`, `/qr`, `/admin-metricas`) e API Route Handlers (`/api/*`).
  * `src/components/` — Componentes client-side (`ProfileForm`, `MatchesDashboard`, `MatchCard`, `QrShareView`, `AdminMetricsView`, `BrandHeader`).
  * `src/lib/` — Regras de negócio, sessão HMAC (`user-session.ts`), autenticação admin (`admin-auth.ts`), rate limit (`rate-limit.ts`), motor de matching (`ai-matcher.ts`, `match-service.ts`), validação e normalização de contato (`validation.ts`, `contact.ts`).
  * `src/config/` — Taxonomia (`taxonomy.ts`) e perfis de demonstração (`demo-profiles.json`).
  * `supabase/` — Migração SQL (`migrations/`) e config CLI (`config.toml`).
  * `scripts/` — Script de seed (`seed-demo.mjs`).

---

## 2. Arquitetura e Fluxos

1. **Cadastro / Edição**: Participante preenche formulário em `/` (`ProfileForm`) e envia `POST /api/users`. O backend valida com Zod, grava no Supabase e emite o cookie `nd_user_session` (`HttpOnly`, HMAC-SHA256). O `id` também é salvo no `localStorage` para conveniência de navegação.
2. **Sessão e Matching**: Em `/matches`, o cliente chama `GET /api/match?userId=...` (ou `POST /api/match` ao clicar em *Atualizar*). O backend valida `nd_user_session`, verifica cache em `users.cached_matches` (TTL 15 min; cooldown 8s para `force: true`; tolerância a pequenas variações de pool) e, se expirado, pré-seleciona até 60 candidatos e aciona o motor Round-Robin (Gemini/Groq com fallback determinístico local).
3. **Conexões e Feedback**: Ao clicar em *Iniciar conversa* (WhatsApp/LinkedIn) ou *Registrar conexão*, `MatchCard` envia `POST /api/connections`, que valida `nd_user_session` contra `from_user_id` e faz `upsert` na tabela `connections`.
4. **Métricas e Admin**: A organização acessa `/admin-metricas`, autentica via `POST /api/admin/login` (recebe cookie `nd_admin_session`) e consulta `GET /api/metrics` ou gerencia perfis demo via `POST /api/admin/demo-cleanup`.

```mermaid
flowchart LR
    U["Participante"] -->|"POST /api/users"| API_U["API Users\n(emite nd_user_session)"]
    U -->|"GET/POST /api/match\n(+ cookie)"| API_M["API Match\n(match-service + cache)"]
    API_M -->|"Cache miss"| AI["ai-matcher\n(Gemini / Groq / Fallback)"]
    U -->|"POST /api/connections\n(+ cookie)"| API_C["API Connections"]
    A["Organização"] -->|"POST /api/admin/login"| API_AL["API Admin Login\n(emite nd_admin_session)"]
    A -->|"GET /api/metrics\nPOST /api/admin/demo-cleanup"| API_AM["API Admin"]
    API_U & API_M & API_C & API_AM -->|"service_role"| DB[("Supabase PostgreSQL\nusers | connections")]
```

---

## 3. Rotas e API

| Método | Rota | Auth exigida | Rate limit | Descrição |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/users` | Pública | 120 req / 10 min por IP | Cadastra participante e emite cookie `nd_user_session`. |
| `GET` | `/api/users/[id]` | `nd_user_session` (`uid === id`) | — | Retorna o perfil completo do participante autenticado. |
| `PATCH` | `/api/users/[id]` | `nd_user_session` (`uid === id`) | — | Atualiza perfil e invalida cache de matches do usuário. |
| `GET` | `/api/match` | `nd_user_session` (`uid === userId`) | — | Retorna matches enriquecidos (cache ou geração IA/fallback). |
| `POST` | `/api/match` | `nd_user_session` (`uid === userId`) | 180 req / 5 min por IP + 15 req / 5 min por `userId` | Força recálculo de matches (respeita cooldown de 8s). |
| `POST` | `/api/connections` | `nd_user_session` (`uid === from_user_id`) | — | Registra/atualiza conexão (`initiated`, `useful`, `pending`). |
| `POST` | `/api/admin/login` | PIN (`ADMIN_PIN`) | 10 req / 15 min por IP | Valida PIN via SHA-256 + `timingSafeEqual` e emite `nd_admin_session`. |
| `DELETE` | `/api/admin/login` | Pública | — | Limpa o cookie `nd_admin_session` (logout). |
| `GET` | `/api/metrics` | `nd_admin_session` | 120 req / min por IP | Agrega métricas do evento, top tags e relatos recentes. |
| `POST` | `/api/admin/demo-cleanup` | `nd_admin_session` | 15 req / min por IP | Remove (`clear_demos`) ou restaura (`reseed_demos`) perfis demo. |

---

## 4. Modelo de Dados

Definido em `supabase/migrations/20261202180000_init_nosso_distrito.sql`:

* **`public.users`**: `id` (UUID PK), `name`, `organization`, `contact_info`, `contact_type` (`whatsapp` | `linkedin` | `url`), `seeking_tags` (`text[]`), `seeking_note`, `seeking`, `offering_tags` (`text[]`), `offering_note`, `offering`, `context`, `open_to_meetup`, `is_demo`, `cached_matches` (`jsonb`), `matches_updated_at`, `matches_pool_count`, `created_at`, `updated_at`.
* **`public.connections`**: `id` (UUID PK), `from_user_id` (FK `users.id` ON DELETE CASCADE), `to_user_id` (FK `users.id` ON DELETE CASCADE), `category` (`direct_matches` | `facilitators` | `synergies`), `status` (`initiated` | `useful` | `pending`), `is_useful`, `feedback_comment`, `created_at`, `updated_at`. Constraints: `from_user_id <> to_user_id` e `unique (from_user_id, to_user_id)`.
* **RLS vs `service_role`**: Ambas as tabelas têm `ENABLE ROW LEVEL SECURITY` sem políticas públicas (`anon` / `authenticated` não possuem acesso direto). Toda leitura e escrita ocorre exclusivamente no backend via `getSupabaseAdmin()` utilizando `SUPABASE_SERVICE_ROLE_KEY`, com controle de autorização aplicado na camada de API do Next.js.

---

## 5. Autenticação e Autorização

* **Sessão de Participante (`src/lib/user-session.ts`)**:
  * No `POST /api/users`, o servidor gera um token `base64url(payload).base64url(HMAC-SHA256)` contendo `{ uid, exp }` (validade de 7 dias), assinado com chave SHA-256 derivada de `USER_SESSION_SECRET` (ou, se ausente na Vercel, derivada com separação de domínio a partir de `SUPABASE_SERVICE_ROLE_KEY`), e grava no cookie `nd_user_session` (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` em produção).
  * Todas as rotas privadas do participante (`GET/PATCH /api/users/[id]`, `GET/POST /api/match`, `POST /api/connections`) validam assinatura, expiração e correspondência do `uid` com o recurso alvo, retornando `403` em falha.
* **Sessão Admin (`src/lib/admin-auth.ts`)**:
  * Sem fallback de PIN padrão: se `ADMIN_PIN` estiver ausente, toda autenticação falha fechada.
  * `POST /api/admin/login` compara o PIN informado usando `SHA-256` + `timingSafeEqual` e emite o cookie `nd_admin_session` (`HttpOnly`, `SameSite=Lax`, validade de 12 horas), assinado com HMAC-SHA256 derivado de `ADMIN_SESSION_SECRET` (ou `ADMIN_PIN`).
  * Falhas de PIN ou sessão geram log estruturado JSON (`admin_pin_rejected` com `path` e `timestamp`, sem o PIN).

---

## 6. Integrações Externas

| Serviço | Uso | Chaves utilizadas | Onde ficam |
| :--- | :--- | :--- | :--- |
| **Supabase** | Persistência PostgreSQL (`users`, `connections`) | `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Apenas server-side (`supabase-admin.ts`, `seed-demo.mjs`) |
| **Google Gemini** | Geração de matches (`gemini-2.5-flash`) | `GEMINI_API_KEY` | Apenas server-side (`ai-matcher.ts`) |
| **Groq** | Geração de matches (`qwen/qwen3.8-27b`, `openai/gpt-oss-120b`) | `GROQ_API_KEY` a `GROQ_API_KEY_5` | Apenas server-side (`ai-matcher.ts`) |
| **Upstash Redis** *(opcional)* | Rate limiting distribuído via REST | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Apenas server-side (`rate-limit.ts`) |
| **Vercel** | Hospedagem e métricas (`@vercel/functions`) | Runtime da plataforma | Server-side (`match-service.ts`, rotas API) |

---

## 7. Variáveis de Ambiente

| Nome | Obrigatória | Descrição | Falha se ausente? |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Sim | URL do projeto Supabase | Sim (erro 500 ao acessar DB) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Não | Chave pública Supabase (não usada atualmente no client) | Não |
| `SUPABASE_SERVICE_ROLE_KEY` | Sim | Chave admin do Supabase (somente servidor) | Sim (erro 500 ao acessar DB) |
| `USER_SESSION_SECRET` | Recomendada | Segredo dedicado HMAC-SHA256 para `nd_user_session` (se ausente, deriva de `SUPABASE_SERVICE_ROLE_KEY`) | Só falha se ambos estiverem ausentes |
| `ADMIN_PIN` | Sim | PIN de acesso ao painel `/admin-metricas` | Sim (login admin sempre rejeitado com 401) |
| `ADMIN_SESSION_SECRET` | Não | Segredo dedicado para cookie admin (deriva de `ADMIN_PIN` se vazio) | Não |
| `GEMINI_API_KEY` | Não* | Chave Google Gemini para matching | Não (usa Groq ou fallback determinístico) |
| `GROQ_API_KEY`..`GROQ_API_KEY_5` | Não* | Até 5 chaves Groq para round-robin | Não (usa Gemini ou fallback determinístico) |
| `UPSTASH_REDIS_REST_URL` | Não | Endpoint REST Upstash para rate limit distribuído | Não (usa fallback in-memory por instância) |
| `UPSTASH_REDIS_REST_TOKEN` | Não | Token Bearer Upstash REST | Não (usa fallback in-memory por instância) |

---

## 8. Status dos Achados

| ID | Status | Arquivos alterados | Commit | Como validar |
| :--- | :--- | :--- | :--- | :--- |
| **F-01** | **Corrigido** | `src/lib/user-session.ts`, `src/app/api/users/route.ts`, `src/app/api/users/[id]/route.ts`, `src/components/ProfileForm.tsx` | `84a0c68` | Chamar `GET` ou `PATCH /api/users/<id>` sem cookie `nd_user_session` → deve retornar `403`. |
| **F-02** | **Corrigido** | `src/app/api/connections/route.ts` | `ff9a270` | Enviar `POST /api/connections` com `from_user_id` diferente do cookie → deve retornar `403`. |
| **F-03** | **Corrigido** | `src/lib/admin-auth.ts`, `.env.example` | `a5ebb87` | Subir sem `ADMIN_PIN` e enviar `POST /api/admin/login` com `{"pin":"2026"}` → deve retornar `401`. |
| **F-04** | **Corrigido** | `src/app/api/match/route.ts`, `src/components/MatchesDashboard.tsx` | `84a0c68` | Chamar `GET /api/match?userId=<id>` sem cookie → deve retornar `403` sem expor `contact_info`. |
| **F-05** | **Corrigido** | `src/lib/rate-limit.ts`, `src/lib/match-service.ts`, rotas `/api/users`, `/api/match`, `/api/metrics`, `/api/admin/*` | `7e733b5` | Enviar >5 `POST /api/admin/login` em sequência do mesmo IP → 6ª tentativa retorna `429`. |
| **F-06** | **Corrigido** | `src/app/api/admin/login/route.ts`, `src/app/api/metrics/route.ts`, `src/app/api/admin/demo-cleanup/route.ts`, `src/components/AdminMetricsView.tsx` | `eb46304`, `4cf5178` | Acessar `/admin-metricas?pin=...` e inspecionar `sessionStorage`: PIN não deve ser lido nem salvo; login ocorre via `POST /api/admin/login` com cookie `HttpOnly`. |
| **F-07** | **Corrigido** | `src/lib/ai-matcher.ts` | `dab8604` | Inspecionar `buildMatchPrompt` (`<UNTRUSTED_*_JSON>`) e `sanitizeReason` (remove tags HTML e URLs). |
| **F-08** | **Corrigido** | `next.config.ts` | `1463811`, `2e499c5` | Inspecionar headers HTTP da resposta (`curl -I`) após `next start`: verificar `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`. |
| **F-09** | **Corrigido** | `src/lib/admin-auth.ts`, `src/app/api/admin/login/route.ts`, `src/app/api/metrics/route.ts`, `src/app/api/admin/demo-cleanup/route.ts` | `eb46304` | Enviar PIN inválido em `/api/admin/login` e confirmar JSON `admin_pin_rejected` nos logs do servidor sem o PIN. |
| **F-10** | **Corrigido** | `src/lib/admin-auth.ts` | `a5ebb87` | Enviar caracteres UTF-8 multi-byte no PIN em `POST /api/admin/login` → deve retornar `401` (não `500`). |
| **F-11** | **Corrigido** | `src/lib/contact.ts` | `22fd7ae` | Enviar `http://linkedin.com/in/teste` ou `https://evil.com` em `POST /api/users` → deve retornar `400`. |
| **F-12** | **Corrigido** | `src/lib/validation.ts` | `f61a5e3` | Enviar tags repetidas em `seeking_tags` no `POST /api/users` → resposta retorna array deduplicado. |

---

## 9. Riscos Residuais e Pendências

* **Rate limit em serverless sem Upstash**: Sem `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN`, o limitador usa memória local por instância na Vercel. Recomenda-se provisionar Upstash Redis ou regras no Vercel WAF para eventos com alto tráfego.
* **CSP com `'unsafe-inline'`**: Necessário para scripts de hidratação do Next.js sem nonce dinâmico por requisição; caso deseje endurecer ainda mais, implementar `proxy.ts` com geração de nonce por request.
* **DAST e painel externo**: Necessário executar testes dinâmicos após o deploy e revisar manualmente no painel da Vercel/Supabase: configuração de `USER_SESSION_SECRET` e `ADMIN_PIN`, ausência de exposição de chaves no bundle e regras de Vercel Firewall/CORS.
* **Observabilidade / LGPD**: Avaliar inclusão futura de endpoint `DELETE /api/users/[id]` autenticado para exclusão de perfil pelo próprio participante e suíte de testes automatizados (`vitest` / `playwright`).

---

## 10. Resultado de Lint / Build / Audit e Testes Locais (Fase 2)

* **Ambiente instalado**: Node.js `v22.23.5` e npm `10.9.9` (`npm ci` instalou 450 pacotes; 451 pacotes auditados).
* **`npm run lint` (`eslint`)**: **Passou** (0 erros, 0 warnings).
* **`tsc --noEmit`**: **Passou** (0 erros de tipagem).
* **`npm run build` (`next build` 16.5.0 / Turbopack com `turbopackPluginRuntimeStrategy: "workerThreads"`)**: **Passou** (compilação em 469ms, checagem TypeScript em 2,5s, 13 páginas estáticas geradas + 7 rotas dinâmicas `/api/*`).
* **`npm audit`**: **0 vulnerabilidades encontradas** (`found 0 vulnerabilities` em 451 pacotes).
* **Varredura estática e correções da Fase 2**:
  * Zero ocorrências de `: any`, zero `console.log` com PII/segredos, zero imports ou rotas mortas em `src/`.
  * Coerência validada entre `supabase/migrations/20261202180000_init_nosso_distrito.sql` e todas as queries em `src/` (`users` e `connections`).
  * Corrigido tratamento de erro 400 vs 500 e `try/catch` em `/api/users`, `/api/users/[id]`, `/api/connections` (tratando FK `23503` como `404`), `/api/match`, `/api/metrics` e `/api/admin/demo-cleanup`, além de `.trim()` em `src/lib/supabase-admin.ts`.
* **Validação no Preview da Vercel (`https://nosso-distrito-4xwcpymd0-gaffe.vercel.app`, `gaffe/nosso-distrito`)**:
  * `GET /` → `200 OK` com `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` e `Strict-Transport-Security`.
  * `PATCH /api/users/[id]`, `POST /api/connections` e `GET /api/match` sem cookie → `403 Forbidden`.
  * `GET /api/metrics` sem cookie admin → `401 Unauthorized`; `POST /api/admin/login` com `{"pin":"2026"}` → `401 Unauthorized`; com `ADMIN_PIN` configurado no Preview → `200 OK` + cookie `nd_admin_session` (`HttpOnly`, `SameSite=lax`, `Secure`).
  * **Pendência no projeto `gaffe/nosso-distrito`**: `vercel env ls` mostrou apenas `USER_SESSION_SECRET` e `ADMIN_PIN` em Preview — ainda faltam `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY` / `GROQ_API_KEY*` nesse projeto Vercel para persistência no banco real.

* **Validação dinâmica local (`next start` em `127.0.0.1:3099`, `NODE_ENV=production`)**:
  * `GET /`, `GET /qr` e `GET /admin-metricas` → `200` com `Content-Security-Policy` e todos os headers de segurança (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`). *(Observação: inspeção de console ao vivo no Chrome DevTools não pôde rodar pois o servidor MCP `chrome_devtools` não estava conectado nesta sessão.)*
  * **Teste `ADMIN_PIN` ausente (falha fechada)**: `POST /api/admin/login` com `{"pin":"2026"}` e `{"pin":""}` → `401`; `GET /api/metrics` sem cookie → `401`.
  * `GET /api/users/[id]`, `PATCH /api/users/[id]`, `GET /api/match` e `POST /api/connections` sem cookie de sessão → `403`.
  * `POST /api/match` e `POST /api/users` com JSON malformado `{` → `400` (consistente, sem `500`).
  * `POST /api/admin/login` com PIN válido → `200` + cookie `nd_admin_session` (`HttpOnly`, `SameSite=lax`, `Secure`); após exceder limite → `429`.
  * `POST /api/users` com `http://linkedin.com/in/teste` e `https://evil.com` → `400`.

---

## 11. Status Final da Produção e Pendências (Seções 1 a 6)

* **URL de Produção**: `https://nosso-distrito-ashen.vercel.app` (painel `/admin-metricas`)
* **Variáveis configuradas na Vercel (`Production` e `Preview`, somente nomes)**:
  * `ADMIN_PIN` *(rotacionada)*
  * `USER_SESSION_SECRET` *(rotacionada)*
* **Variáveis ausentes na Vercel e localmente (necessárias para banco e IA)**:
  * Obrigatórias (Supabase): `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
  * Opcionais (IA — sem elas usa fallback determinístico local): `GEMINI_API_KEY`, `GROQ_API_KEY`..`GROQ_API_KEY_5`
* **Status das Seções 1 a 6**:
  1. **IDE / Windows**: Concluído (`.vscode/settings.json`, `Set-ExecutionPolicy RemoteSigned`, `tsc` 0 erros, `eslint` 0 erros, `next-env.d.ts` + `.next/types` presentes).
  2. **Variáveis na Vercel**: Parcial (`ADMIN_PIN` e `USER_SESSION_SECRET` configuradas; `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY` ausentes em todas as fontes locais/CLI).
  3. **Rotação de segredos**: Concluído (`ADMIN_PIN` de 24 caracteres e `USER_SESSION_SECRET` de 32 bytes rotacionados em `Production`, `Preview` e `.env.local`).
  4. **Banco de dados**: Pendente de credenciais (`supabase` CLI não instalado/autenticado e chaves Supabase ausentes; SQL em `supabase/migrations/20261202180000_init_nosso_distrito.sql` já habilita RLS nas tabelas `users` e `connections` sem policies públicas).
  5. **Redeploy e validação em Produção**: Executado para rotas sem DB (`GET /` 200 + headers, 403, 401, rotação de PIN); fluxo completo E2E com cadastro/match/connections/metrics no banco bloqueado apenas pelas 2 chaves do Supabase.
  6. **Higiene**: Concluído (`npm audit` 0 vulnerabilidades, commits limpos e `git push origin main`).
