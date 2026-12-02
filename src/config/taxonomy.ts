export interface TaxonomyOption {
  id: string;
  label: string;
  hint: string;
}

export const SEEKING_OPTIONS: readonly TaxonomyOption[] = [
  {
    id: 'Investimento / Capital',
    label: 'Investimento / Capital',
    hint: 'Aporte anjo, seed ou fomento financeiro',
  },
  {
    id: 'Projetos para investir',
    label: 'Projetos para investir',
    hint: 'Startups ou iniciativas prontas para aporte',
  },
  {
    id: 'Talento / Colaborador',
    label: 'Talento / Colaborador',
    hint: 'Dev, IA, produto ou operação para somar no time',
  },
  {
    id: 'Entrar em projeto',
    label: 'Entrar em projeto',
    hint: 'Aplicar minhas habilidades em uma startup ou iniciativa',
  },
  {
    id: 'Parceria institucional',
    label: 'Parceria institucional',
    hint: 'Conexão com governo, universidades, hubs ou entidades',
  },
  {
    id: 'Parceria privada / Clientes',
    label: 'Parceria privada / Clientes',
    hint: 'Empresas, pilotos comerciais ou novos clientes',
  },
  {
    id: 'Sócio / Co-fundador',
    label: 'Sócio / Co-fundador',
    hint: 'Alguém para construir e dividir a liderança',
  },
  {
    id: 'Mentoria / Fomento',
    label: 'Mentoria / Fomento',
    hint: 'Orientação estratégica, editais ou abertura de portas',
  },
] as const;

export const OFFERING_OPTIONS: readonly TaxonomyOption[] = [
  {
    id: 'Empreendedor / Projeto',
    label: 'Empreendedor / Projeto',
    hint: 'Tenho startup, produto ou solução em andamento',
  },
  {
    id: 'Dev / IA / Tecnologia',
    label: 'Dev / IA / Tecnologia',
    hint: 'Desenvolvimento, dados, engenharia ou IA aplicada',
  },
  {
    id: 'Talento / Especialista',
    label: 'Talento / Especialista',
    hint: 'Design, negócios, produto, urbanismo ou operação',
  },
  {
    id: 'Investidor / Capital',
    label: 'Investidor / Capital',
    hint: 'Capital próprio, fundo, tese ou rede de investidores',
  },
  {
    id: 'Líder Institucional',
    label: 'Líder Institucional',
    hint: 'Setor público, universidade, hub ou instituição de apoio',
  },
  {
    id: 'Líder Corporativo',
    label: 'Líder Corporativo',
    hint: 'Empresa privada buscando inovação aberta ou parcerias',
  },
  {
    id: 'Pesquisador / Academia',
    label: 'Pesquisador / Academia',
    hint: 'Pesquisa aplicada, extensão, P&D ou labs universitários',
  },
  {
    id: 'Mentor / Conselheiro',
    label: 'Mentor / Conselheiro',
    hint: 'Experiência prática, validação ou acesso a rede',
  },
] as const;

export const CATEGORY_KEYS = ['direct_matches', 'facilitators', 'synergies'] as const;
export type MatchCategoryKey = (typeof CATEGORY_KEYS)[number];

export interface MatchCategoryMeta {
  key: MatchCategoryKey;
  label: string;
  description: string;
  emptyTitle: string;
  emptyHint: string;
}

export const CATEGORY_LABEL_MAP: Record<MatchCategoryKey, string> = {
  direct_matches: 'Match direto',
  facilitators: 'Facilitadores',
  synergies: 'Sinergia',
};

export const MATCH_CATEGORIES: readonly MatchCategoryMeta[] = [
  {
    key: 'direct_matches',
    label: 'Match direto',
    description:
      'Quem resolve diretamente o que você busca ou precisa exatamente do que você oferece hoje.',
    emptyTitle: 'Nenhum match direto encontrado agora',
    emptyHint:
      'Novos participantes entram a todo momento — toque em Atualizar em alguns minutos.',
  },
  {
    key: 'facilitators',
    label: 'Facilitadores',
    description:
      'Líderes institucionais, mentores e articuladores capazes de abrir portas e destravar caminhos.',
    emptyTitle: 'Nenhum facilitador sugerido neste ciclo',
    emptyHint:
      'Toque em Atualizar quando mais gestores, mentores e líderes entrarem no evento.',
  },
  {
    key: 'synergies',
    label: 'Sinergia',
    description:
      'Pares com desafios parecidos ou frentes complementares para parcerias laterais no Distrito.',
    emptyTitle: 'Nenhuma sinergia mapeada ainda',
    emptyHint: 'Complete seu contexto em duas linhas para refinar parcerias complementares.',
  },
] as const;
