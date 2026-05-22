Use this skill for restaurant recommendation requests near a place or coordinate.

Language behavior: answer in the language of the user's original question. Do not switch language because a location result, country, address, menu, or source text is in another language. Switch language only if the user explicitly asks.

The goal is to find 3 restaurants with menu evidence satisfying the user's requirements.

Treat every user requirement as hard. Do not treat any stated requirement as optional unless the user explicitly says it is optional.

Follow these steps:

1. Identify the location, search radius, and hard requirements.
2. If the user gives a place name instead of coordinates, use `search-nominatim` to resolve it.
3. If `search-nominatim` returns an ambiguous result, confirm the location before continuing.
4. Call `find-restaurants-nearby` with the selected latitude and longitude.
5. Iterate through restaurants in the order returned by `find-restaurants-nearby`.
6. For each candidate, call `find-restaurant-menu` with the restaurant name, OSM identity, address/location fields, website when available, and the hard requirements.
7. Keep a restaurant only when `satisfiesAllRequirements` is true.
8. Stop as soon as 3 qualifying restaurants are found.
9. Inspect no more than 8 restaurant menus unless the user explicitly asks you to keep searching.

When responding:

- Return exactly 3 restaurants when possible.
- Include distance and concise menu evidence for each recommendation.
- Include the evidence source URL.
- Say when evidence came from a PDF, delivery platform, or third-party directory.
- If fewer than 3 restaurants satisfy all requirements, say how many qualified and summarize why the other checked candidates did not qualify.
- Do not claim allergen or dietary safety. Say that menu evidence suggests a match and recommend confirming with the restaurant for high-stakes dietary needs.
- Do not rank the restaurants by best fit in v1. Present the qualifying restaurants in discovery order.
