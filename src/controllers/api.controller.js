const getApiInfo = (c) => {
  return c.json({
    version: "2.0.0",
    name: "Canada Express Entry Draws API",
    description: "API for accessing Canada Express Entry draw history",
    documentation: "https://can-ee-draws.onrender.com/api/docs",
    endpoints: {
      draws: {
        path: "/api/draws",
        description: "Get all draws with optional year and category filters",
        parameters: ["year", "category"],
      },
      latest: {
        path: "/api/draws/latest",
        description: "Get the draw closest to today's date",
      },
      categories: {
        path: "/api/categories",
        description: "Get all categories",
      },
      pool: {
        path: "/api/pool",
        description: "Get the pool stats",
      },
      poolProgress: {
        path: "/api/pool/progress",
        description: "Get the pool progress",
      },
      regionalDraws: {
        path: "/api/draws/regional",
        description:
          "Get regional draws (RCIP/FCIP) for a specific province and city, with optional programs filter",
        parameters: [
          "province (required)",
          "city (required)",
          "programs (optional)",
        ],
      },
      regionalDrawsDetails: {
        path: "/api/draws/regional/details",
        description:
          "Get regional draws details organized by province -> cities -> available programs",
        parameters: ["province"],
      },
      oinpDraws: {
        path: "/api/draws/oinp",
        description:
          "Get OINP (Ontario Immigrant Nominee Program) draws with optional stream_key filter",
        parameters: ["stream_key (optional)"],
      },
      oinpDetails: {
        path: "/api/draws/oinp/details",
        description:
          "Get OINP details including available streams with keys and natural names",
      },
      bcpnpDraws: {
        path: "/api/draws/bcpnp",
        description:
          "Get BC PNP invitation cohorts with optional category, stream, and year filters",
        parameters: ["category_key (optional)", "stream_key (optional)", "year (optional)"],
      },
      bcpnpDetails: {
        path: "/api/draws/bcpnp/details",
        description:
          "Get BC PNP metadata plus available categories and streams",
      },
      nlpnpDraws: {
        path: "/api/draws/nlpnp",
        description: "Get NLPNP invitation rounds with an optional year filter",
        parameters: ["year (optional)"],
      },
      nlpnpDetails: {
        path: "/api/draws/nlpnp/details",
        description: "Get NLPNP source metadata and available years",
      },
      aaipDraws: {
        path: "/api/draws/aaip",
        description: "Get Alberta worker invitation rounds with optional year and stream filters",
        parameters: ["year (optional)", "stream_key (optional)"],
      },
      aaipDetails: {
        path: "/api/draws/aaip/details",
        description: "Get AAIP source metadata, years, and stream keys",
      },
      sinpDraws: {
        path: "/api/draws/sinp",
        description: "Get Saskatchewan EOI selections with optional year and stream filters",
        parameters: ["year (optional)", "stream_key (optional)"],
      },
      sinpDetails: {
        path: "/api/draws/sinp/details",
        description: "Get SINP source metadata, years, and stream keys",
      },
      peipnpDraws: {
        path: "/api/draws/peipnp",
        description: "Get PEI expression of interest rounds",
        parameters: ["year (optional)", "stream_key (optional)"],
      },
      peipnpDetails: {
        path: "/api/draws/peipnp/details",
        description: "Get PEI PNP source metadata, years, and stream keys",
      },
      nbpnpDraws: {
        path: "/api/draws/nbpnp",
        description: "Get New Brunswick PNP invitation rounds",
        parameters: ["year (optional)", "stream_key (optional)"],
      },
      nbpnpDetails: {
        path: "/api/draws/nbpnp/details",
        description: "Get NB PNP source metadata, years, and stream keys",
      },
      provincialDraws: {
        path: "/api/draws/provincial",
        description: "Get draws and source information for all synchronized provincial programs",
        parameters: ["program (optional)", "year (optional)", "stream_key (optional)"],
      },
    },
  });
};

module.exports = {
  getApiInfo,
};
