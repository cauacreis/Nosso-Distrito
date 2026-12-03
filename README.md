# Nosso Distrito — Conexões Intencionais no Hub Goiás

Plataforma web de matchmaking intencional em tempo real desenvolvida para o evento **TerritórIA** no **Hub Goiás** (Distrito de Inovação e IA de Goiás / GO.IA, Setor Leste Universitário).

**Aplicação em produção:** https://nosso-distrito.vercel.app/

---

## O que é a solução

Em eventos de inovação e tecnologia, empreendedores, desenvolvedores, pesquisadores de IA, investidores, mentores e líderes institucionais/corporativos muitas vezes saem sem encontrar exatamente as pessoas que complementam seus projetos naquele momento.

O **Nosso Distrito** resolve esse gargalo conectando participantes **ao vivo em menos de 1 minuto**, direto pelo navegador (via QR Code projetado no evento), com recomendações explicadas por inteligência artificial e contato imediato por WhatsApp ou LinkedIn.

### Como funciona na prática

1. **Cadastro de intenção em 4 passos (`/`)**
   - O participante preenche nome, startup/empresa/instituição, contato (WhatsApp com DDD ou LinkedIn), disponibilidade para café/almoço no Hub Goiás, **o que busca hoje**, **o que oferece / seu papel** e um **contexto em duas linhas** (com prévia ao vivo do cartão).
2. **Motor de Match Inteligente + Diretório (`/matches`)**
   - Cruza o perfil do participante com os demais inscritos usando IA (**Google Gemini** e **Groq** em round-robin, com fallback determinístico local por complementaridade de tags e contexto) e organiza as sugestões em três categorias práticas:
     - **Match direto:** quem resolve diretamente o que você busca ou precisa do que você oferece.
     - **Facilitadores:** líderes institucionais, mentores, investidores e articuladores capazes de abrir portas.
     - **Sinergia:** pares com desafios semelhantes ou frentes complementares para parcerias no ecossistema.
   - Inclui também a aba **Participantes**, um diretório pesquisável de todos os inscritos reais do evento com revelação sob demanda do link de conversa (protegida por sessão e rate limit, sem expor contatos em massa).
3. **Conversa direta e registro de impacto**
   - Cada card permite iniciar conversa com um clique (mensagem pré-preenchida no WhatsApp ou abertura direta do perfil no LinkedIn) e registrar se a conversa foi proveitosa com um comentário curto.
4. **QR Code para projeção (`/qr`)**
   - Página dedicada com QR Code dinâmico e cópia rápida do link oficial para exibição nos telões e entrada instantânea dos participantes.
5. **Painel da Organização (`/admin-metricas`)**
   - Painel protegido por PIN administrativo (`ADMIN_PIN` via cookie `HttpOnly` HMAC) com indicadores ao vivo:
     - Total de participantes reais vs. perfis de exemplo, abertos a café/almoço, conversas iniciadas e taxa de conexões proveitosas.
     - Pulso de demandas e ofertas mais frequentes e relatos recentes das conexões.
     - Gestão completa de perfis (**Gerenciar perfis**): busca, filtro (`Todos`, `Reais`, `Exemplos`), edição inline, alternância de perfil demo/real, limpeza/restauração de exemplos e exclusão com confirmação.

---

## Stack e Arquitetura

- **Frontend / Backend:** Next.js `16.5.0` (App Router, `cacheComponents: true`), React `19.3.1`, TypeScript `5`, Tailwind CSS `4.3.3`, `lucide-react`, `qrcode`, `zod`
- **Banco de Dados:** Supabase (PostgreSQL com RLS habilitado sem políticas públicas; acesso exclusivo no servidor via `@supabase/supabase-js` usando `SUPABASE_SERVICE_ROLE_KEY`)
- **IA & Matching:** `@google/genai` (`gemini-2.5-flash`) + Groq REST API (`qwen/qwen3.8-27b`, `openai/gpt-oss-120b`) com orçamento de latência e fallback determinístico
- **Rate Limit & Telemetria:** `@vercel/functions` e Upstash Redis REST opcional (com fallback in-memory por instância)

### Segurança e privacidade

- Sessão de participante via cookie `HttpOnly` HMAC-SHA256 (`nd_user_session`) validada nas rotas `/api/users/[id]`, `/api/match`, `/api/connections` e `/api/directory/contact`.
- Sessão administrativa via cookie `HttpOnly` HMAC-SHA256 (`nd_admin_session`) validada com `SHA-256` + `timingSafeEqual`.
- Proteção contra prompt injection nos prompts de IA (`<UNTRUSTED_*_JSON>` e sanitização de `reason`), normalização estrita de WhatsApp/LinkedIn e headers de segurança/CSP configurados em [next.config.ts](next.config.ts).

---

## Estrutura do Projeto

```text
src/
├── app/
│   ├── page.tsx                  # Cadastro e edição de perfil do participante
│   ├── matches/page.tsx          # Painel de matches e diretório de participantes
│   ├── qr/page.tsx               # QR Code do evento para projeção
│   ├── admin-metricas/page.tsx   # Painel administrativo (métricas e gestão de perfis)
│   └── api/                      # Route Handlers (users, match, connections, directory, metrics, admin)
├── components/                   # Componentes client-side da interface
├── config/                       # Taxonomia oficial (taxonomy.ts) e perfis demo (demo-profiles.json)
└── lib/                          # Motor de match, auth/sessão, validação, contato, rate limit e Supabase admin
supabase/
└── migrations/                   # Migrações SQL do banco (tabelas public.users e public.connections)
docs/
└── RELATORIO_APLICACAO.md        # Relatório técnico detalhado de arquitetura e validações
```

---

## Executando Localmente

### Pré-requisitos

- **Node.js `22.x`**
- Um projeto **Supabase** com a migração [supabase/migrations/20261202180000_init_nosso_distrito.sql](supabase/migrations/20261202180000_init_nosso_distrito.sql) aplicada.

### Variáveis de ambiente (`.env.local`)

Configure as variáveis no servidor (sem nunca commitar arquivos `.env*`):

| Variável | Obrigatória | Descrição |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Sim | URL do projeto Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Sim | Chave `service_role` do Supabase (apenas server-side) |
| `USER_SESSION_SECRET` | Recomendada | Segredo HMAC-SHA256 para o cookie `nd_user_session` |
| `ADMIN_PIN` | Sim | PIN alfanumérico de acesso ao `/admin-metricas` |
| `ADMIN_SESSION_SECRET` | Não | Segredo dedicado para o cookie `nd_admin_session` |
| `GEMINI_API_KEY` | Não* | Chave Google Gemini para geração de matches |
| `GROQ_API_KEY`..`GROQ_API_KEY_5` | Não* | Chaves Groq para round-robin de matching |
| `UPSTASH_REDIS_REST_URL` / `TOKEN` | Não | Rate limiting distribuído via Upstash Redis |

*\*Caso nenhuma chave de IA esteja configurada, o sistema utiliza automaticamente o motor determinístico local.*

### Instalação e verificação

```bash
npm ci
npm run dev
```

Antes de abrir qualquer Pull Request, valide tipagem, lint e build de produção:

```bash
npx tsc --noEmit
npm run lint
npm run build
```

Mais detalhes técnicos em [docs/RELATORIO_APLICACAO.md](docs/RELATORIO_APLICACAO.md).
