import { handleExotelMissedCallGet } from "@/lib/server/exotel/exotel-missed-call-handler";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const result = await handleExotelMissedCallGet(request.url);
  return new Response(result.body, {
    status: result.status,
    headers: result.headers,
  });
}