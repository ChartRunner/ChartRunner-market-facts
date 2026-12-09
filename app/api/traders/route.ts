import { failure, limited, ok, params } from "@/lib/http";
import { isNet } from "@/lib/nets";
import { ATTRIBUTION, SourceError, topTraders } from "@/lib/server";

export async function GET(request: Request) {
  const lim = limited(request);
  if (lim) return lim;
  const q = params(request, ["net", "address"]);
  if (q instanceof Response) return q;
  const net = q.get("net");
  try {
    if (!isNet(net)) throw new SourceError("not_found", "invalid network");
    return ok({ traders: await topTraders(net, q.get("address") ?? ""), attribution: ATTRIBUTION });
  } catch (e) {
    return failure(e);
  }
}
