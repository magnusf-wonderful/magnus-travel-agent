import { s, w } from "@wonderful/types/schema";

const DEFAULT_MAX_PAGES = 3;
const MAX_MAX_PAGES = 5;
const DEFAULT_MAX_NAVIGATION_DEPTH = 1;
const MAX_NAVIGATION_DEPTH = 2;
const DEFAULT_PROVIDER = "serpapi";
const SEARCH_API_KEY_SECRET = "SEARCH_API_KEY";

const params = s.object({
  restaurantName: s.string().describe("Restaurant name"),
  osmType: s.string().describe("OSM element type, if known").optional(),
  osmId: s.number().describe("OSM element id, if known").optional(),
  latitude: s.number().describe("Restaurant latitude").optional(),
  longitude: s.number().describe("Restaurant longitude").optional(),
  address: s.string().describe("Restaurant address, if known").optional(),
  city: s.string().describe("Restaurant city, if known").optional(),
  country: s.string().describe("Restaurant country, if known").optional(),
  website: s
    .string()
    .describe("Known restaurant website, if available")
    .optional(),
  hardRequirements: s
    .array(s.string())
    .describe("All user requirements that must be satisfied"),
  maxPages: s
    .number()
    .describe("Maximum pages or PDFs to inspect. Defaults to 3.")
    .optional(),
  maxNavigationDepth: s
    .number()
    .describe("Maximum same-site link depth. Defaults to 1.")
    .optional(),
});

type SearchResult = {
  title?: string;
  url: string;
  snippet?: string;
};

type SourceType =
  | "official_site"
  | "menu_page"
  | "pdf_menu"
  | "delivery_platform"
  | "review_site"
  | "other";

type Source = {
  url: string;
  title?: string;
  sourceType: SourceType;
  contentType?: string;
  confidence: number;
};

type MatchingItem = {
  name: string;
  description?: string;
  price?: string;
  matchedRequirements: string[];
  sourceUrl: string;
  confidence: number;
};

type NonMatchingEvidence = {
  requirement: string;
  reason: string;
  sourceUrl?: string;
};

type FindMenuInput = {
  restaurantName: string;
  osmType?: string;
  osmId?: number;
  latitude?: number;
  longitude?: number;
  address?: string;
  city?: string;
  country?: string;
  website?: string;
  hardRequirements: string[];
  maxPages?: number;
  maxNavigationDepth?: number;
};

type PageContent = {
  url: string;
  title?: string;
  text: string;
  links: Array<{ url: string; text: string }>;
  source: Source;
  warnings: string[];
};

type FindMenuDeps = {
  search: (query: string, maxResults: number) => Promise<SearchResult[]>;
  fetch: typeof fetch;
  now?: () => Date;
  provider?: string;
};

function clampInteger(value: number | undefined, fallback: number, min: number, max: number) {
  const normalized = Number.isFinite(value) ? Math.floor(value as number) : fallback;
  return Math.min(Math.max(normalized, min), max);
}

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function normalizeForMatch(value: string) {
  return normalizeWhitespace(value)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function uniq<T>(items: T[]) {
  return Array.from(new Set(items));
}

function decodeHtmlEntities(value: string) {
  const namedEntities: Record<string, string> = {
    amp: "&",
    apos: "'",
    gt: ">",
    lt: "<",
    nbsp: " ",
    quot: '"',
  };

  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
    const lower = String(entity).toLowerCase();
    if (lower.startsWith("#x")) {
      const parsed = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(parsed) ? String.fromCharCode(parsed) : match;
    }

    if (lower.startsWith("#")) {
      const parsed = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(parsed) ? String.fromCharCode(parsed) : match;
    }

    return namedEntities[lower] ?? match;
  });
}

function htmlToText(html: string) {
  return decodeHtmlEntities(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(br|p|div|section|article|li|tr|h[1-6])\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .split("\n")
    .map(normalizeWhitespace)
    .filter(Boolean)
    .join("\n");
}

function extractTitle(html: string) {
  const match = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return match ? normalizeWhitespace(htmlToText(match[1])) : undefined;
}

function getAttribute(tag: string, name: string) {
  const pattern = new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const match = tag.match(pattern);
  return match?.[2] ?? match?.[3] ?? match?.[4];
}

function extractLinks(html: string, baseUrl: string) {
  const links: Array<{ url: string; text: string }> = [];
  const pattern = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(html))) {
    const href = getAttribute(match[1], "href");
    if (!href) {
      continue;
    }

    const url = resolveHttpUrl(href, baseUrl);
    if (!url) {
      continue;
    }

    links.push({
      url,
      text: normalizeWhitespace(htmlToText(match[2])),
    });
  }

  return links;
}

function resolveHttpUrl(value: string, baseUrl?: string) {
  try {
    const url = baseUrl ? new URL(value, baseUrl) : new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return undefined;
    }

    url.hash = "";
    return url.toString();
  } catch {
    return undefined;
  }
}

function getHostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

function isSameSite(baseUrl: string, candidateUrl: string) {
  const base = getHostname(baseUrl);
  const candidate = getHostname(candidateUrl);

  if (!base || !candidate) {
    return false;
  }

  return candidate === base || candidate.endsWith(`.${base}`);
}

function looksLikeMenuLink(link: { url: string; text: string }) {
  const normalized = normalizeForMatch(`${link.url} ${link.text}`);
  return /\b(menu|food|order|pdf|dinner|lunch|brunch|breakfast)\b/.test(
    normalized,
  );
}

function domainMatches(website: string | undefined, url: string) {
  if (!website) {
    return false;
  }

  const expected = getHostname(website);
  const actual = getHostname(url);

  return Boolean(expected && actual && (actual === expected || actual.endsWith(`.${expected}`)));
}

function classifySource(url: string, contentType: string | undefined, website?: string): SourceType {
  const hostname = getHostname(url) ?? "";
  const normalizedUrl = url.toLowerCase();

  if (contentType?.includes("pdf") || normalizedUrl.endsWith(".pdf")) {
    return "pdf_menu";
  }

  if (
    /\b(ubereats|doordash|grubhub|deliveroo|wolt|just-eat|opentable|resy)\b/.test(
      hostname,
    )
  ) {
    return "delivery_platform";
  }

  if (/\b(tripadvisor|yelp|foursquare|google)\b/.test(hostname)) {
    return "review_site";
  }

  if (domainMatches(website, url)) {
    return "official_site";
  }

  if (/\b(menu|order|food|dinner|lunch|brunch)\b/.test(normalizedUrl)) {
    return "menu_page";
  }

  return "other";
}

function sourceConfidence(sourceType: SourceType) {
  switch (sourceType) {
    case "official_site":
      return 0.95;
    case "pdf_menu":
      return 0.9;
    case "menu_page":
      return 0.75;
    case "delivery_platform":
      return 0.65;
    case "review_site":
      return 0.45;
    default:
      return 0.35;
  }
}

function getContentType(response: Response) {
  return response.headers.get("content-type")?.toLowerCase();
}

function extractPdfText(data: ArrayBuffer) {
  const bytes = new Uint8Array(data);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  const textFragments = Array.from(binary.matchAll(/\(([^()]{3,})\)/g)).map(
    (match) => match[1],
  );

  return normalizeWhitespace(
    textFragments
      .join(" ")
      .replace(/\\n/g, " ")
      .replace(/\\r/g, " ")
      .replace(/\\t/g, " ")
      .replace(/\\\(/g, "(")
      .replace(/\\\)/g, ")"),
  );
}

async function inspectUrl(
  url: string,
  deps: FindMenuDeps,
  input: FindMenuInput,
): Promise<PageContent> {
  const response = await deps.fetch(url, {
    headers: {
      Accept:
        "text/html,application/xhtml+xml,application/pdf;q=0.9,text/plain;q=0.8,*/*;q=0.5",
      "User-Agent": "wonderful-travel-agent/1.0",
    },
  });

  const responseUrl = response.url || url;
  const contentType = getContentType(response);
  const sourceType = classifySource(responseUrl, contentType, input.website);
  const source: Source = {
    url: responseUrl,
    sourceType,
    contentType,
    confidence: sourceConfidence(sourceType),
  };
  const warnings: string[] = [];

  if (!response.ok) {
    return {
      url: responseUrl,
      text: "",
      links: [],
      source,
      warnings: [
        `Could not fetch ${responseUrl}: ${response.status} ${response.statusText}`,
      ],
    };
  }

  if (contentType?.includes("pdf") || responseUrl.toLowerCase().endsWith(".pdf")) {
    const text = extractPdfText(await response.arrayBuffer());
    if (!text) {
      warnings.push(`PDF menu could not be parsed as text: ${responseUrl}`);
    }

    return {
      url: responseUrl,
      text,
      links: [],
      source: {
        ...source,
        sourceType: "pdf_menu",
        confidence: sourceConfidence("pdf_menu"),
      },
      warnings,
    };
  }

  if (
    contentType &&
    !contentType.includes("html") &&
    !contentType.includes("text/plain")
  ) {
    return {
      url: responseUrl,
      text: "",
      links: [],
      source,
      warnings: [`Unsupported content type ${contentType} at ${responseUrl}`],
    };
  }

  const html = await response.text();
  const title = extractTitle(html);
  const text = htmlToText(html);
  const links = extractLinks(html, responseUrl);

  if (!text && /<script\b/i.test(html)) {
    warnings.push(`Page may require JavaScript rendering: ${responseUrl}`);
  }

  return {
    url: responseUrl,
    title,
    text,
    links,
    source: {
      ...source,
      title,
    },
    warnings,
  };
}

const requirementSynonyms: Record<string, string[]> = {
  vegan: ["vegan", "plant based", "plantbased", "dairy free", "egg free"],
  vegetarian: ["vegetarian", "veggie", "meatless"],
  "gluten free": ["gluten free", "gluten-free", "gf"],
  halal: ["halal"],
  kosher: ["kosher"],
  kids: ["kids", "children", "childrens", "family"],
};

function termsForRequirement(requirement: string) {
  const normalized = normalizeForMatch(requirement);
  const terms = [normalized];

  for (const [key, synonyms] of Object.entries(requirementSynonyms)) {
    if (normalized.includes(normalizeForMatch(key))) {
      terms.push(...synonyms.map(normalizeForMatch));
    }
  }

  return uniq(terms.filter(Boolean));
}

function extractCandidateLines(text: string) {
  const lines = text
    .split(/\n+/)
    .map(normalizeWhitespace)
    .filter((line) => line.length >= 3 && line.length <= 240);

  if (lines.length > 0) {
    return lines;
  }

  const sentences = text
    .split(/[.!?]+/)
    .map(normalizeWhitespace)
    .filter((line) => line.length >= 3 && line.length <= 240);

  return sentences;
}

function extractPrice(line: string) {
  return line.match(/(?:[$€£]\s?\d+(?:[.,]\d{2})?|\d+(?:[.,]\d{2})?\s?(?:kr|dkk|eur|usd))/i)?.[0];
}

function lineName(line: string) {
  const withoutPrice = line.replace(/(?:[$€£]\s?\d+(?:[.,]\d{2})?|\d+(?:[.,]\d{2})?\s?(?:kr|dkk|eur|usd))/gi, "");
  return normalizeWhitespace(withoutPrice).slice(0, 120) || line.slice(0, 120);
}

function findRequirementMatches(
  pages: PageContent[],
  hardRequirements: string[],
) {
  const matchingItems: MatchingItem[] = [];
  const matchedRequirements = new Set<string>();

  for (const requirement of hardRequirements) {
    const terms = termsForRequirement(requirement);

    for (const page of pages) {
      const lines = extractCandidateLines(page.text);
      const matchedLine = lines.find((line) => {
        const normalizedLine = normalizeForMatch(line);
        return terms.some((term) => normalizedLine.includes(term));
      });

      if (!matchedLine) {
        continue;
      }

      matchedRequirements.add(requirement);
      const existing = matchingItems.find(
        (item) => item.name === lineName(matchedLine) && item.sourceUrl === page.url,
      );

      if (existing) {
        existing.matchedRequirements = uniq([
          ...existing.matchedRequirements,
          requirement,
        ]);
      } else {
        matchingItems.push({
          name: lineName(matchedLine),
          description: matchedLine,
          price: extractPrice(matchedLine),
          matchedRequirements: [requirement],
          sourceUrl: page.url,
          confidence: page.source.confidence,
        });
      }

      break;
    }
  }

  const nonMatchingEvidence: NonMatchingEvidence[] = hardRequirements
    .filter((requirement) => !matchedRequirements.has(requirement))
    .map((requirement) => ({
      requirement,
      reason: "No matching menu text was found in the inspected sources.",
    }));

  return {
    matchingItems,
    nonMatchingEvidence,
    satisfiesAllRequirements:
      hardRequirements.length > 0 &&
      hardRequirements.every((requirement) => matchedRequirements.has(requirement)),
  };
}

function normalizeKnownWebsite(website: string | undefined) {
  if (!website?.trim()) {
    return undefined;
  }

  return resolveHttpUrl(website.trim()) ?? resolveHttpUrl(`https://${website.trim()}`);
}

export function buildMenuSearchQueries(input: FindMenuInput) {
  const location = input.address ?? input.city ?? input.country;
  const queries = [
    location
      ? `"${input.restaurantName}" "${location}" menu`
      : `"${input.restaurantName}" menu`,
  ];

  if (input.city) {
    queries.push(`"${input.restaurantName}" "${input.city}" official menu`);
  }

  const website = normalizeKnownWebsite(input.website);
  const hostname = website ? getHostname(website) : undefined;
  if (hostname) {
    queries.push(`site:${hostname} menu`);
  }

  for (const requirement of input.hardRequirements) {
    queries.push(`"${input.restaurantName}" ${requirement} menu`);
  }

  return uniq(queries);
}

function addUniqueUrl(
  urls: Array<{ url: string; title?: string }>,
  url: string | undefined,
  title?: string,
) {
  if (!url || urls.some((entry) => entry.url === url)) {
    return;
  }

  urls.push({ url, title });
}

async function collectCandidateUrls(input: FindMenuInput, deps: FindMenuDeps) {
  const queries = buildMenuSearchQueries(input);
  const urls: Array<{ url: string; title?: string }> = [];
  const knownWebsite = normalizeKnownWebsite(input.website);
  addUniqueUrl(urls, knownWebsite, `${input.restaurantName} website`);

  for (const query of queries) {
    const results = await deps.search(query, 5);
    for (const result of results) {
      addUniqueUrl(urls, resolveHttpUrl(result.url), result.title);
    }
  }

  return { queries, urls };
}

async function inspectCandidateUrls(input: FindMenuInput, deps: FindMenuDeps) {
  const maxPages = clampInteger(input.maxPages, DEFAULT_MAX_PAGES, 1, MAX_MAX_PAGES);
  const maxNavigationDepth = clampInteger(
    input.maxNavigationDepth,
    DEFAULT_MAX_NAVIGATION_DEPTH,
    0,
    MAX_NAVIGATION_DEPTH,
  );
  const { queries, urls } = await collectCandidateUrls(input, deps);
  const inspected: PageContent[] = [];
  const warnings: string[] = [];
  const queue = urls.map((entry) => ({ ...entry, depth: 0, parentUrl: entry.url }));
  const seen = new Set<string>();

  while (queue.length > 0 && inspected.length < maxPages) {
    const next = queue.shift();
    if (!next || seen.has(next.url)) {
      continue;
    }
    seen.add(next.url);

    try {
      const page = await inspectUrl(next.url, deps, input);
      inspected.push(page);
      warnings.push(...page.warnings);

      if (next.depth >= maxNavigationDepth) {
        continue;
      }

      for (const link of page.links) {
        if (
          inspected.length + queue.length >= maxPages ||
          seen.has(link.url) ||
          !isSameSite(page.url, link.url) ||
          !looksLikeMenuLink(link)
        ) {
          continue;
        }

        queue.push({
          url: link.url,
          title: link.text,
          depth: next.depth + 1,
          parentUrl: page.url,
        });
      }
    } catch (error: any) {
      warnings.push(`Could not inspect ${next.url}: ${error?.message ?? String(error)}`);
    }
  }

  return { queries, inspected, warnings };
}

export async function findRestaurantMenuCore(
  input: FindMenuInput,
  deps: FindMenuDeps,
) {
  const hardRequirements = input.hardRequirements
    .map(normalizeWhitespace)
    .filter(Boolean);
  const checkedAt = (deps.now?.() ?? new Date()).toISOString();
  const provider = deps.provider ?? DEFAULT_PROVIDER;

  if (!input.restaurantName.trim()) {
    return {
      error: "Restaurant name is required.",
      restaurantName: input.restaurantName,
      checkedAt,
      provider,
    };
  }

  if (hardRequirements.length === 0) {
    return {
      error: "At least one hard requirement is required.",
      restaurantName: input.restaurantName,
      checkedAt,
      provider,
    };
  }

  const { queries, inspected, warnings } = await inspectCandidateUrls(
    { ...input, hardRequirements },
    deps,
  );
  const sources = inspected.map((page) => page.source);
  const menuFound = inspected.some((page) => page.text.length > 0);
  const matches = findRequirementMatches(inspected, hardRequirements);

  return {
    restaurantName: input.restaurantName,
    checkedAt,
    provider,
    searchQueries: queries,
    menuFound,
    satisfiesAllRequirements: matches.satisfiesAllRequirements,
    hardRequirements,
    sources,
    matchingItems: matches.matchingItems,
    nonMatchingEvidence: matches.nonMatchingEvidence,
    summary: matches.satisfiesAllRequirements
      ? `Found menu evidence satisfying all ${hardRequirements.length} requirements.`
      : `Could not find menu evidence for all ${hardRequirements.length} requirements.`,
    warnings: uniq(warnings),
  };
}

function getSearchApiKey(ctx: any) {
  try {
    const value = ctx.secrets.get(SEARCH_API_KEY_SECRET);
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  } catch {
    // Missing secrets are handled by the caller.
  }

  return undefined;
}

async function searchSerpApi(apiKey: string, query: string, maxResults: number) {
  const url = new URL("https://serpapi.com/search.json");
  url.searchParams.set("engine", "google");
  url.searchParams.set("q", query);
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("num", String(maxResults));

  const response = await fetch(url.toString(), {
    headers: {
      Accept: "application/json",
    },
  });
  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data?.error ??
        `SerpAPI request failed with ${response.status} ${response.statusText}`,
    );
  }

  const organicResults = Array.isArray(data?.organic_results)
    ? data.organic_results
    : [];

  return organicResults
    .map((result: any) => ({
      title: result.title,
      url: result.link,
      snippet: result.snippet,
    }))
    .filter((result: SearchResult) => Boolean(result.url));
}

export default w.tool({
  name: "find-restaurant-menu",
  description:
    "Search the web, inspect menu pages or PDFs, and decide whether a restaurant satisfies all hard menu requirements",
  params,
  handler: async (ctx, params) => {
    const apiKey = getSearchApiKey(ctx);
    const knownWebsite = normalizeKnownWebsite(params.website);

    if (!apiKey && !knownWebsite) {
      return {
        error:
          "Missing SEARCH_API_KEY secret and no restaurant website was provided for direct inspection.",
      };
    }

    return findRestaurantMenuCore(params, {
      provider: DEFAULT_PROVIDER,
      fetch,
      search: async (query, maxResults) => {
        if (!apiKey) {
          return [];
        }

        return searchSerpApi(apiKey, query, maxResults);
      },
    });
  },
});
