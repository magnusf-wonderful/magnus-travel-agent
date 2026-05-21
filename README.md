# Travel Agent

Wonderful agent that answers travel weather questions by validating a city, fetching a forecast, and assessing whether rain is likely on the requested date. It can also find a potential hiking route between two coordinate locations through OpenRouteService.

## Project Shape

- Agent: `magnus_travel_agent`
- Account: `src/account.ts`
- Environment: `sandbox`
- Skills: `weather_forecast`, `route_planning`
- Tools: `search-nominatim`, `get-weather-forecast`, `find-hiking-route`

## Validate Locally

Requirements:

- Wonderful CLI available through `npx wonderful`
- Wonderful CLI authenticated for the target environment
- `WONDERFUL_SECRET_OPEN_ROUTE_SERVICE_KEY` set in `.env.local` for route planning
- Network access for `npx`, Nominatim, Open-Meteo, and OpenRouteService

Wonderful local secrets are JSON values. For a string API key, keep the JSON quotes inside the env value:

```bash
WONDERFUL_SECRET_OPEN_ROUTE_SERVICE_KEY="your-openrouteservice-key"
```

```bash
npm run check
```

This runs Wonderful discovery and builds all tools from `src/account.ts`.

Optional tool smoke tests:

```bash
npx wonderful run --account src/account.ts --yes --params '{"query":"Pamplona"}' search-nominatim
npx wonderful run --account src/account.ts --yes --params '{"latitude":42.815686,"longitude":-1.6522353}' get-weather-forecast
npx wonderful run --account src/account.ts --env .env.local --yes --params '{"start":{"latitude":43.1631,"longitude":-1.2379},"finish":{"latitude":43.0096,"longitude":-1.3047}}' find-hiking-route
```

## Deploy

Do not deploy from automation unless you intend to update the sandbox agent.

```bash
npm run deploy:sandbox
```

Equivalent direct command:

```bash
npx wonderful deploy agents magnus_travel_agent --account src/account.ts --env sandbox --yes
```

Deploying the agent also deploys the referenced `weather_forecast` skill and its tools by default.
