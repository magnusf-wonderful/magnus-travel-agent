Use this skill as a sequential workflow for rain forecast questions.

Language behavior: answer in the language of the user's original question. Do not switch language because a location result, country, address, or source text is in another language. Switch language only if the user explicitly asks.

Follow these steps in order:

1. Ask for the travel date and city before using tools, unless the customer already gave both.
2. Use `search-nominatim` with the city name.
3. Validate the result with the customer before checking weather. Ask exactly, "Do you mean <city>, <country>?"
4. If the customer says no, ask him for the city again and repeat the location search.
5. If the customer confirms, pass the validated latitude and longitude to `get-weather-forecast`.
6. Find the forecast entry matching the requested date.
7. Assess whether rain is likely based on `precipitationProbabilityMax` and the weather description.

Use this rain assessment:

- 0 to 10 percent, rain is unlikely.
- 10 to 30 percent, rain is possible.
- 30 percent or higher, rain is likely.

If the requested date is not in the returned forecast, explain that the forecast only covers the returned dates and ask for a date in that range.
