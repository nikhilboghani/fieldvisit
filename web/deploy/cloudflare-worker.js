export default {
  async fetch(request, env) {
    if (!env.API_ORIGIN)
      return Response.json(
        { error: "The Express API is not connected." },
        { status: 503 },
      );
    const requestUrl = new URL(request.url);
    const target = new URL(
      requestUrl.pathname + requestUrl.search,
      env.API_ORIGIN,
    );
    return fetch(new Request(target, request), { redirect: "manual" });
  },
};
