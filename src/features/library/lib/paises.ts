/**
 * Normalização geográfica compartilhada entre Autoria, Mapa e Repertório.
 * Mapeia nomes livres (PT-BR, inglês, siglas ISO e países constituintes como Inglaterra)
 * para um rótulo canônico em português e código ISO-3166-1 alpha-2.
 */

export interface PaisNormalizado {
  /** Código ISO-3166-1 alpha-2 (ex.: 'BR', 'GB', 'JP'), ou null se não reconhecido no mapa. */
  code: string | null;
  /** Rótulo canônico em português para exibição e agrupamento. */
  label: string;
}

interface CountryEntry {
  code: string;
  label: string;
  aliases: readonly string[];
}

const COUNTRIES: readonly CountryEntry[] = [
  // Américas
  { code: 'BR', label: 'Brasil', aliases: ['brazil', 'br', 'bra'] },
  { code: 'US', label: 'Estados Unidos', aliases: ['eua', 'usa', 'us', 'estados unidos da america', 'united states', 'united states of america', 'america'] },
  { code: 'CA', label: 'Canadá', aliases: ['canada', 'ca', 'can'] },
  { code: 'MX', label: 'México', aliases: ['mexico', 'mx', 'mex'] },
  { code: 'AR', label: 'Argentina', aliases: ['ar', 'arg'] },
  { code: 'CL', label: 'Chile', aliases: ['cl', 'chl'] },
  { code: 'CO', label: 'Colômbia', aliases: ['colombia', 'co', 'col'] },
  { code: 'PE', label: 'Peru', aliases: ['pe', 'per'] },
  { code: 'UY', label: 'Uruguai', aliases: ['uruguay', 'uy', 'ury'] },
  { code: 'PY', label: 'Paraguai', aliases: ['paraguay', 'py', 'pry'] },
  { code: 'BO', label: 'Bolívia', aliases: ['bolivia', 'bo', 'bol'] },
  { code: 'EC', label: 'Equador', aliases: ['ecuador', 'ec', 'ecu'] },
  { code: 'VE', label: 'Venezuela', aliases: ['ve', 'ven'] },
  { code: 'CU', label: 'Cuba', aliases: ['cu', 'cub'] },
  { code: 'DO', label: 'República Dominicana', aliases: ['dominican republic', 'do', 'dom'] },
  { code: 'HT', label: 'Haiti', aliases: ['ht', 'hti'] },
  { code: 'JM', label: 'Jamaica', aliases: ['jm', 'jam'] },
  { code: 'PR', label: 'Porto Rico', aliases: ['puerto rico', 'pr', 'pri'] },
  { code: 'GT', label: 'Guatemala', aliases: ['gt', 'gtm'] },
  { code: 'CR', label: 'Costa Rica', aliases: ['cr', 'cri'] },
  { code: 'PA', label: 'Panamá', aliases: ['panama', 'pa', 'pan'] },

  // Europa
  {
    code: 'GB',
    label: 'Reino Unido',
    aliases: [
      'uk', 'gb', 'gbr', 'united kingdom', 'gra bretanha', 'great britain', 'britain',
      'inglaterra', 'england', 'escocia', 'scotland', 'pais de gales', 'gales', 'wales',
      'irlanda do norte', 'northern ireland',
    ],
  },
  { code: 'IE', label: 'Irlanda', aliases: ['ireland', 'ie', 'irl'] },
  { code: 'PT', label: 'Portugal', aliases: ['pt', 'prt'] },
  { code: 'ES', label: 'Espanha', aliases: ['spain', 'es', 'esp'] },
  { code: 'FR', label: 'França', aliases: ['france', 'fr', 'fra'] },
  { code: 'IT', label: 'Itália', aliases: ['italy', 'it', 'ita'] },
  { code: 'DE', label: 'Alemanha', aliases: ['germany', 'de', 'deu'] },
  { code: 'NL', label: 'Países Baixos', aliases: ['holanda', 'netherlands', 'holland', 'nl', 'nld'] },
  { code: 'BE', label: 'Bélgica', aliases: ['belgium', 'be', 'bel'] },
  { code: 'CH', label: 'Suíça', aliases: ['switzerland', 'ch', 'che'] },
  { code: 'AT', label: 'Áustria', aliases: ['austria', 'at', 'aut'] },
  { code: 'SE', label: 'Suécia', aliases: ['sweden', 'se', 'swe'] },
  { code: 'NO', label: 'Noruega', aliases: ['norway', 'no', 'nor'] },
  { code: 'DK', label: 'Dinamarca', aliases: ['denmark', 'dk', 'dnk'] },
  { code: 'FI', label: 'Finlândia', aliases: ['finland', 'fi', 'fin'] },
  { code: 'IS', label: 'Islândia', aliases: ['iceland', 'is', 'isl'] },
  { code: 'PL', label: 'Polônia', aliases: ['poland', 'pl', 'pol'] },
  { code: 'CZ', label: 'República Tcheca', aliases: ['tchequia', 'czechia', 'czech republic', 'cz', 'cze'] },
  { code: 'HU', label: 'Hungria', aliases: ['hungary', 'hu', 'hun'] },
  { code: 'RO', label: 'Romênia', aliases: ['romania', 'ro', 'rou'] },
  { code: 'GR', label: 'Grécia', aliases: ['greece', 'gr', 'grc'] },
  { code: 'RU', label: 'Rússia', aliases: ['russia', 'ru', 'rus', 'uniao sovietica', 'urss'] },
  { code: 'UA', label: 'Ucrânia', aliases: ['ukraine', 'ua', 'ukr'] },
  { code: 'TR', label: 'Turquia', aliases: ['turkey', 'turkiye', 'tr', 'tur'] },
  { code: 'HR', label: 'Croácia', aliases: ['croatia', 'hr', 'hrv'] },
  { code: 'RS', label: 'Sérvia', aliases: ['serbia', 'rs', 'srb'] },
  { code: 'BG', label: 'Bulgária', aliases: ['bulgaria', 'bg', 'bgr'] },
  { code: 'SK', label: 'Eslováquia', aliases: ['slovakia', 'sk', 'svk'] },
  { code: 'SI', label: 'Eslovênia', aliases: ['slovenia', 'si', 'svn'] },
  { code: 'LT', label: 'Lituânia', aliases: ['lithuania', 'lt', 'ltu'] },
  { code: 'LV', label: 'Letônia', aliases: ['latvia', 'lv', 'lva'] },
  { code: 'EE', label: 'Estônia', aliases: ['estonia', 'ee', 'est'] },
  { code: 'BY', label: 'Bielorrússia', aliases: ['belarus', 'by', 'blr'] },

  // Ásia
  { code: 'JP', label: 'Japão', aliases: ['japan', 'jp', 'jpn'] },
  { code: 'KR', label: 'Coreia do Sul', aliases: ['south korea', 'coreia', 'korea', 'kr', 'kor'] },
  { code: 'KP', label: 'Coreia do Norte', aliases: ['north korea', 'kp', 'prk'] },
  { code: 'CN', label: 'China', aliases: ['cn', 'chn', 'hong kong'] },
  { code: 'TW', label: 'Taiwan', aliases: ['tw', 'twn'] },
  { code: 'IN', label: 'Índia', aliases: ['india', 'in', 'ind'] },
  { code: 'PK', label: 'Paquistão', aliases: ['pakistan', 'pk', 'pak'] },
  { code: 'BD', label: 'Bangladesh', aliases: ['bd', 'bgd'] },
  { code: 'TH', label: 'Tailândia', aliases: ['thailand', 'th', 'tha'] },
  { code: 'VN', label: 'Vietnã', aliases: ['vietnam', 'vn', 'vnm'] },
  { code: 'PH', label: 'Filipinas', aliases: ['philippines', 'ph', 'phl'] },
  { code: 'ID', label: 'Indonésia', aliases: ['indonesia', 'id', 'idn'] },
  { code: 'MY', label: 'Malásia', aliases: ['malaysia', 'my', 'mys'] },
  { code: 'IR', label: 'Irã', aliases: ['iran', 'ir', 'irn'] },
  { code: 'IQ', label: 'Iraque', aliases: ['iraq', 'iq', 'irq'] },
  { code: 'IL', label: 'Israel', aliases: ['il', 'isr'] },
  { code: 'PS', label: 'Palestina', aliases: ['palestine', 'ps', 'pse'] },
  { code: 'LB', label: 'Líbano', aliases: ['lebanon', 'lb', 'lbn'] },
  { code: 'SY', label: 'Síria', aliases: ['syria', 'sy', 'syr'] },
  { code: 'SA', label: 'Arábia Saudita', aliases: ['saudi arabia', 'sa', 'sau'] },
  { code: 'AE', label: 'Emirados Árabes Unidos', aliases: ['uae', 'united arab emirates', 'ae', 'are'] },
  { code: 'AF', label: 'Afeganistão', aliases: ['afghanistan', 'af', 'afg'] },
  { code: 'KZ', label: 'Cazaquistão', aliases: ['kazakhstan', 'kz', 'kaz'] },
  { code: 'MN', label: 'Mongólia', aliases: ['mongolia', 'mn', 'mng'] },
  { code: 'NP', label: 'Nepal', aliases: ['np', 'npl'] },
  { code: 'LK', label: 'Sri Lanka', aliases: ['lk', 'lka'] },

  // África
  { code: 'NG', label: 'Nigéria', aliases: ['nigeria', 'ng', 'nga'] },
  { code: 'ZA', label: 'África do Sul', aliases: ['south africa', 'za', 'zaf'] },
  { code: 'EG', label: 'Egito', aliases: ['egypt', 'eg', 'egy'] },
  { code: 'MA', label: 'Marrocos', aliases: ['morocco', 'ma', 'mar'] },
  { code: 'DZ', label: 'Argélia', aliases: ['algeria', 'dz', 'dza'] },
  { code: 'TN', label: 'Tunísia', aliases: ['tunisia', 'tn', 'tun'] },
  { code: 'KE', label: 'Quênia', aliases: ['kenya', 'ke', 'ken'] },
  { code: 'ET', label: 'Etiópia', aliases: ['ethiopia', 'et', 'eth'] },
  { code: 'GH', label: 'Gana', aliases: ['ghana', 'gh', 'gha'] },
  { code: 'SN', label: 'Senegal', aliases: ['sn', 'sen'] },
  { code: 'AO', label: 'Angola', aliases: ['ao', 'ago'] },
  { code: 'MZ', label: 'Moçambique', aliases: ['mozambique', 'mz', 'moz'] },
  { code: 'CV', label: 'Cabo Verde', aliases: ['cape verde', 'cv', 'cpv'] },
  { code: 'CM', label: 'Camarões', aliases: ['cameroon', 'cm', 'cmr'] },
  { code: 'TZ', label: 'Tanzânia', aliases: ['tanzania', 'tz', 'tza'] },
  { code: 'UG', label: 'Uganda', aliases: ['ug', 'uga'] },
  { code: 'ZW', label: 'Zimbábue', aliases: ['zimbabwe', 'zw', 'zwe'] },
  { code: 'CD', label: 'República Democrática do Congo', aliases: ['congo', 'dr congo', 'cd', 'cod'] },
  { code: 'SD', label: 'Sudão', aliases: ['sudan', 'sd', 'sdn'] },
  { code: 'MG', label: 'Madagascar', aliases: ['mg', 'mdg'] },

  // Oceania
  { code: 'AU', label: 'Austrália', aliases: ['australia', 'au', 'aus'] },
  { code: 'NZ', label: 'Nova Zelândia', aliases: ['new zealand', 'nz', 'nzl'] },
];

export function dobrarTextoGeo(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[-_./]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const LOOKUP = new Map<string, { code: string; label: string }>();
const BY_CODE = new Map<string, string>();

for (const entry of COUNTRIES) {
  BY_CODE.set(entry.code, entry.label);
  LOOKUP.set(dobrarTextoGeo(entry.label), { code: entry.code, label: entry.label });
  for (const alias of entry.aliases) {
    LOOKUP.set(dobrarTextoGeo(alias), { code: entry.code, label: entry.label });
  }
}

export function nomePaisPorCodigo(code: string): string | null {
  return BY_CODE.get(code.toUpperCase()) ?? null;
}

/** Normaliza um único nome de país. Retorna null se vazio. */
export function normalizarPais(valor: string | null | undefined): PaisNormalizado | null {
  const texto = (valor ?? '').replace(/\s+/g, ' ').trim();
  if (!texto) return null;
  const conhecido = LOOKUP.get(dobrarTextoGeo(texto));
  if (conhecido) return { code: conhecido.code, label: conhecido.label };
  return {
    code: null,
    label: texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1),
  };
}

/**
 * Extrai e normaliza um ou mais países separados por `,`, `;`, `/` ou ` e ` (coproduções/coautorias),
 * removendo duplicatas já normalizadas (ex.: "Inglaterra / Escócia" → apenas "Reino Unido").
 */
export function extrairPaises(valor: string | null | undefined): PaisNormalizado[] {
  const texto = (valor ?? '').trim();
  if (!texto) return [];
  const partes = texto
    .split(/\s*(?:,|;|\/|\|)\s*/)
    .map(parte => parte.trim())
    .filter(Boolean);

  const vistos = new Set<string>();
  const resultado: PaisNormalizado[] = [];
  for (const parte of partes) {
    const norm = normalizarPais(parte);
    if (!norm) continue;
    const chave = norm.code ?? `raw:${dobrarTextoGeo(norm.label)}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    resultado.push(norm);
  }
  return resultado;
}
