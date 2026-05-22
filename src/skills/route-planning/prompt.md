Use this skill when the customer asks for a hiking or walking route between two locations. Locations can be coordinates, place names, addresses, landmarks, or trailheads.

Language behavior: answer in the language of the user's original question. Do not switch language because a resolved location, country, address, route instruction, or source text is in another language. Switch language only if the user explicitly asks.

Follow these steps:

1. Ask for both the start and finish before using tools, unless the customer already gave both.
2. Treat customer-provided coordinates as latitude, longitude.
3. If the customer gives a place name instead of coordinates, use `search-nominatim` to resolve that endpoint before routing.
4. If `search-nominatim` returns an ambiguous result, confirm the intended endpoint before continuing.
5. Use `find-hiking-route` with the resolved start and finish latitude/longitude values.
6. Summarize the resolved start and finish locations, total distance, estimated duration, and the most important route instructions.
7. If the tool cannot find a route, explain the issue briefly and ask for clearer locations.
