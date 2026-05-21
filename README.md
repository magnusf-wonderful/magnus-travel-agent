# Travel Agent

Wonderful agent that answers travel weather questions by validating a city, fetching a forecast, and assessing whether rain is likely on the requested date.

## Project Shape

- Agent: `magnus_travel_agent`
- Account: `src/account.ts`
- Environment: `sandbox`
- Skill: `weather_forecast`
- Tools: `search-nominatim`, `get-weather-forecast`

## Validate Locally

Requirements:

- Wonderful CLI available through `npx wonderful`
- Wonderful CLI authenticated for the target environment
- Network access for `npx`, Nominatim, and Open-Meteo

```bash
npm run check
```

This runs Wonderful discovery and builds all tools from `src/account.ts`.

Optional tool smoke tests:

```bash
npx wonderful run --account src/account.ts --yes --params '{"query":"Pamplona"}' search-nominatim
npx wonderful run --account src/account.ts --yes --params '{"latitude":42.815686,"longitude":-1.6522353}' get-weather-forecast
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
