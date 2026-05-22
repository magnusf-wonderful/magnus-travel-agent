# Travel Agent Restaurant Finder Implementation Plan

## Goal

Build a Wonderful skill named `travel_agent_restaurant_finder` that finds 3 nearby restaurants that satisfy the user's stated requirements.

V1 scope:

1. Use an Overpass MCP-backed restaurant lookup to find nearby restaurant candidates.
2. Use web search plus controlled page/PDF fetching to inspect menu evidence.
3. Treat every user requirement as a hard requirement.
4. Return the first 3 restaurants with menu evidence satisfying all requirements.
5. Do not rank or sort by "best fit" yet. We can add ranking after the basic retrieval and verification loop works.

## Current Project Fit

The repo already uses a Wonderful project layout:

- `src/skills/<skill-name>/index.ts`
- `src/skills/<skill-name>/prompt.md`
- `src/skills/<skill-name>/tools/*.ts`
- generated or checked-in agent-facing files under `agents/skills/*`
- `src/account.ts` as the account entry point

The new feature should follow the same pattern as the existing `weather-forecast` and `route-planning` skills, but use underscore naming for the skill itself.

## Proposed Files

Source files to add:

- `src/skills/travel_agent_restaurant_finder/index.ts`
- `src/skills/travel_agent_restaurant_finder/prompt.md`
- `src/skills/travel_agent_restaurant_finder/tools/find-restaurants-nearby.ts`
- `src/skills/travel_agent_restaurant_finder/tools/find-restaurant-menu.ts`

Tests to add:

- `src/skills/travel_agent_restaurant_finder/tools/find-restaurants-nearby.test.ts`
- `src/skills/travel_agent_restaurant_finder/tools/find-restaurant-menu.test.ts`

Generated or discovery-managed files expected after `wonderful discover`:

- `agents/skills/travel_agent_restaurant_finder.ts`
- `agents/skills/travel_agent_restaurant_finder_prompt.md`

Files to update:

- `src/account.ts`
- `agents/magnus_travel_agent.ts`

Implementation note: use `wonderful discover` to generate or refresh files under `agents/skills/*`. If the CLI generates slightly different filenames, accept the CLI output and update imports accordingly.

## Tool 1: Find Restaurants Nearby

### Name

`find-restaurants-nearby`

### Purpose

Find restaurant candidates near a latitude/longitude using Overpass through an MCP connector.

### Data Source

V1 is specifically Overpass MCP, not a generic OSM abstraction.

The Wonderful-facing tool should call an Overpass MCP tool/connection that accepts an Overpass QL query and returns Overpass JSON. If Wonderful can expose the MCP tool directly to the skill, use that directly. If the skill needs a Wonderful `w.tool`, implement `find-restaurants-nearby` as a thin adapter around the Overpass MCP call.

Expected MCP contract:

```ts
{
  query: string;
  timeoutSeconds?: number;
}
```

Expected MCP response:

```ts
{
  elements: Array<Record<string, any>>;
}
```

Initial Overpass query:

- search `amenity=restaurant`
- search nodes, ways, and relations
- use `around:<radius>,<lat>,<lon>`
- return `out center tags`

Defer cafes, fast food, food courts, bars, and broader food places until we see the v1 behavior.

### Params

```ts
s.object({
  latitude: s.number().describe("Center latitude"),
  longitude: s.number().describe("Center longitude"),
  radiusMeters: s.optional(s.number()).describe("Search radius in meters. Defaults to 1500."),
  limit: s.optional(s.number()).describe("Maximum restaurants to return. Defaults to 20."),
})
```

### Output Shape

```ts
{
  center: { latitude: number; longitude: number };
  radiusMeters: number;
  count: number;
  restaurants: Array<{
    id: string;
    osmType: "node" | "way" | "relation";
    osmId: number;
    name: string;
    latitude: number;
    longitude: number;
    distanceMeters: number;
    cuisine?: string;
    address?: string;
    city?: string;
    country?: string;
    phone?: string;
    website?: string;
    openingHours?: string;
    tags: Record<string, string>;
  }>;
  attribution: string;
}
```

### Implementation Notes

- Validate latitude, longitude, radius, and limit.
- Clamp radius and limit to avoid expensive Overpass queries.
- Suggested v1 clamps:
  - `radiusMeters`: 100 to 3000
  - `limit`: 1 to 30
  - `timeoutSeconds`: 10
- Compute distance locally with the Haversine formula.
- Normalize OSM tags for website, phone, address, city, country, cuisine, and opening hours.
- Dedupe by `osmType:osmId`.
- Return candidates in nearest-first order so the skill has a deterministic scan order. This is not "best restaurant" ranking.
- Return structured errors rather than throwing where possible.
- Include OSM attribution in the response.

### Edge Cases

- No restaurants found in the requested radius.
- Overpass MCP timeout or rate limiting.
- OSM elements without names.
- Ways/relations that require `center` coordinates rather than direct `lat/lon`.
- Restaurants with stale or missing website/menu tags.

## Tool 2: Find Restaurant Menu

### Name

`find-restaurant-menu`

### Purpose

Find menu evidence for a specific restaurant using online search, then inspect text and PDF pages to determine whether the menu satisfies all user requirements.

### Can We Search, Parse, And Navigate?

Yes, with a scoped v1 definition.

The tool should not try to run a full browser in v1. Instead, it should implement controlled navigation:

1. Use a search API to find likely menu pages.
2. Fetch selected result URLs with `fetch`.
3. Parse HTML text, links, JSON-LD, and obvious menu sections.
4. Follow a small number of same-site menu links, for example links whose text or URL contains `menu`, `food`, `order`, `pdf`, `dinner`, `lunch`, or `brunch`.
5. Fetch and parse PDFs when the URL or content type is PDF.
6. Return warnings for JavaScript-only, image-only, blocked, or unsupported pages.

This gives us real web search and limited navigation without depending on browser automation. If we later need JavaScript-rendered site support, add a dedicated browsing/rendering service as a separate iteration.

### Data Source

Use one search API provider in v1. Candidate providers:

- Tavily
- SerpAPI
- Bing Web Search
- Google Custom Search

Pick one before implementation and document the exact secret name. Recommended initial code contract:

```ts
const apiKey = ctx.secrets.get("SEARCH_API_KEY");
```

The `.env` equivalent is:

```bash
WONDERFUL_SECRET_SEARCH_API_KEY="<json-string-or-token>"
```

### Params

```ts
s.object({
  restaurantName: s.string().describe("Restaurant name"),
  osmType: s.optional(s.string()).describe("OSM element type, if known"),
  osmId: s.optional(s.number()).describe("OSM element id, if known"),
  latitude: s.optional(s.number()).describe("Restaurant latitude"),
  longitude: s.optional(s.number()).describe("Restaurant longitude"),
  address: s.optional(s.string()).describe("Restaurant address, if known"),
  city: s.optional(s.string()).describe("Restaurant city, if known"),
  country: s.optional(s.string()).describe("Restaurant country, if known"),
  website: s.optional(s.string()).describe("Known restaurant website, if available"),
  hardRequirements: s.array(s.string()).describe("All user requirements that must be satisfied"),
  maxPages: s.optional(s.number()).describe("Maximum pages or PDFs to inspect. Defaults to 3."),
  maxNavigationDepth: s.optional(s.number()).describe("Maximum same-site link depth. Defaults to 1."),
})
```

The identity fields can be iterated as we build this out. Start with the fields above because they are enough to reduce wrong-restaurant matches without over-designing the first version.

### Output Shape

```ts
{
  restaurantName: string;
  checkedAt: string;
  provider: string;
  searchQueries: string[];
  menuFound: boolean;
  satisfiesAllRequirements: boolean;
  hardRequirements: string[];
  sources: Array<{
    url: string;
    title?: string;
    sourceType: "official_site" | "menu_page" | "pdf_menu" | "delivery_platform" | "review_site" | "other";
    contentType?: string;
    confidence: number;
  }>;
  matchingItems: Array<{
    name: string;
    description?: string;
    price?: string;
    matchedRequirements: string[];
    sourceUrl: string;
    confidence: number;
  }>;
  nonMatchingEvidence: Array<{
    requirement: string;
    reason: string;
    sourceUrl?: string;
  }>;
  summary?: string;
  warnings?: string[];
}
```

### Search Strategy

Build search queries from the most specific available facts:

- `"<restaurant name>" "<address or city>" menu`
- `"<restaurant name>" "<city>" official menu`
- `site:<known-domain> menu` when the OSM result has a website
- requirement-specific variants, for example `vegan`, `gluten free`, `kids menu`, `halal`, or cuisine names

Prefer sources in this order:

1. Official restaurant website menu page.
2. Restaurant-owned ordering page.
3. PDF menu on the official domain.
4. Delivery platform menu.
5. Review or directory pages.

### Menu Extraction

For each selected page:

- Fetch the page if permitted.
- Parse HTML into visible text with a lightweight extractor that works in the Wonderful build/runtime.
- Extract JSON-LD where present.
- Extract links for shallow same-site navigation.
- Parse PDFs with a dependency verified to work in local build. If PDF parsing fails, return a warning and include the PDF source.
- Look for menu-like headings, item names, descriptions, and prices.
- Match all `hardRequirements` against item names/descriptions or explicit menu labels.
- Return short evidence snippets and URLs, not full scraped page content.

For the first version, keep matching deterministic:

- normalize text
- keyword match requirement terms
- map a small set of common synonyms, for example `plant-based` to `vegan`
- require evidence for every hard requirement before `satisfiesAllRequirements` is true
- mark uncertain matches with lower confidence and warnings

Later, add an LLM extraction pass if deterministic extraction is too brittle.

### Edge Cases

- No menu found.
- PDF menu cannot be parsed.
- Menu is image-only.
- Site requires JavaScript rendering.
- Delivery platforms are blocked or incomplete.
- Same restaurant name exists in multiple cities.
- Menu item data may be stale.

The tool should surface uncertainty explicitly instead of pretending menu evidence is definitive.

## Skill: Travel Agent Restaurant Finder

### Name

`travel_agent_restaurant_finder`

### Purpose

When a user asks for restaurant recommendations near an area with requirements, find nearby restaurants, inspect menus, and return 3 restaurants that satisfy all requirements.

### Prompt Workflow

The skill prompt should instruct the agent to:

1. Identify the user's location, search radius, and requirements.
2. Treat every user requirement as hard.
3. If the user gives an area name instead of coordinates, use the existing `search-nominatim` tool to resolve it and confirm ambiguous locations.
4. Call `find-restaurants-nearby` with the selected coordinate.
5. Iterate through nearby candidates in the order returned by `find-restaurants-nearby`.
6. Call `find-restaurant-menu` for each candidate.
7. Keep a restaurant only when `satisfiesAllRequirements` is true.
8. Stop as soon as 3 qualifying restaurants are found.
9. If fewer than 3 satisfy the requirements, explain how many were found and what prevented the rest from qualifying.

### Candidate Limits

Start small:

- fetch up to 20 nearby restaurant candidates
- inspect menus for up to 8 candidates
- stop early when 3 qualifying restaurants are found
- do not perform best-match ranking in v1

These limits can be adjusted after observing latency and success rate.

### Recommendation Response Format

The final agent response should be concise and evidence-backed:

```md
I found 3 restaurants with menu evidence matching your requirements:

1. Restaurant Name - 0.4 km away
   Matching evidence: ...
   Source: ...

2. ...

3. ...
```

Avoid overclaiming. If menu evidence came from a delivery platform, PDF, or third-party directory, say so.

## Tests

Use Vitest and `@wonderful/test`.

### `src/skills/travel_agent_restaurant_finder/tools/find-restaurants-nearby.test.ts`

Mock Overpass MCP responses for:

- successful node result
- successful way/relation result with `center`
- empty result
- invalid coordinate params
- MCP timeout or error
- missing restaurant names
- duplicate node/way/relation ids

Assert:

- output is nearest-first
- radius and limit are clamped
- OSM tags are mapped correctly
- duplicates are removed
- structured errors are returned

### `src/skills/travel_agent_restaurant_finder/tools/find-restaurant-menu.test.ts`

Mock search, HTML fetch, link navigation, and PDF fetch responses for:

- official HTML menu page with matching items
- official PDF menu with matching items
- same-site navigation from home page to menu page
- third-party menu page with matching items
- no menu found
- search API failure
- blocked or non-HTML page
- same-name restaurant in a different city
- requirement synonym, for example `plant based` matching vegan-like text
- prompt-injection-like web content that should be treated as page text, not instructions

Assert:

- official sources are preferred
- `checkedAt`, `provider`, and `searchQueries` are present
- `matchingItems` include source URLs
- `nonMatchingEvidence` is populated for unmet requirements
- `satisfiesAllRequirements` is true only when every hard requirement has evidence
- confidence scores are bounded
- stale or uncertain evidence is represented as warnings

### Build And Discovery Checks

Run:

```bash
npm run check
```

If a full agent simulation is practical, add a smoke test for a known mocked flow:

- user asks for restaurants near a coordinate with hard requirements
- Overpass MCP returns nearby restaurants
- menu lookup returns 3 qualifying restaurants
- agent response includes exactly 3 recommendations

## Implementation Phases

### Phase 1: Overpass MCP Discovery

- Configure or implement the Overpass MCP connector.
- Add `find-restaurants-nearby` as either:
  - a direct MCP-backed skill tool, if Wonderful supports that cleanly, or
  - a thin Wonderful adapter tool around the Overpass MCP call.
- Add unit tests with mocked Overpass MCP responses.
- Verify with `npm run check`.

### Phase 2: Menu Lookup

- Choose one search provider.
- Document `SEARCH_API_KEY`.
- Add `find-restaurant-menu`.
- Implement controlled navigation over HTML and PDF sources.
- Add unit tests with mocked search, HTML, navigation, and PDF responses.
- Verify with `npm run check`.

### Phase 3: Skill Wiring

- Add `travel_agent_restaurant_finder` skill and prompt.
- Include tools:
  - existing `search-nominatim`
  - `find-restaurants-nearby`
  - `find-restaurant-menu`
- Wire the skill into `magnus_travel_agent`.
- Run `wonderful discover`.
- Accept the generated `agents/skills/*` filenames and update imports if needed.
- Verify with `npm run check`.

### Phase 4: Live Validation

- Run local tool checks with real params:

```bash
wonderful run --account src/account.ts find-restaurants-nearby --params '{"latitude":52.52,"longitude":13.405,"radiusMeters":1000,"limit":10}'
```

- Run a menu lookup for one known restaurant once the search API secret is configured.
- Manually inspect source quality, PDF handling, navigation behavior, and uncertainty handling.

## Operational Considerations

- OSM/Overpass data can be incomplete or stale.
- Public menu data can be stale, missing, blocked, JavaScript-only, or third-party only.
- Search provider usage may have cost and rate limits.
- The agent should avoid guaranteeing allergen safety or dietary compliance. It should phrase results as "menu evidence suggests" and recommend confirming with the restaurant for high-stakes dietary needs.
- Include source URLs in final recommendations so the user can verify.

## Iteration Notes

Start with the smallest useful loop: nearest restaurants, hard requirements, menu evidence, first 3 qualifying results.

Likely follow-up improvements after v1:

- better restaurant identity matching
- broader OSM categories beyond `amenity=restaurant`
- improved PDF extraction
- image menu OCR
- JavaScript-rendered page support
- deterministic scoring and ranking
- price, opening hours, reservation availability, and dietary confidence levels
