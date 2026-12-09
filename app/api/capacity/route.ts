import { failure, limited, ok, params } from "@/lib/http";
import { isNet } from "@/lib/nets";
import { ATTRIBUTION, SourceError, practiceCapacity } from "@/lib/server";

export async function GET(request: Request) {
  const lim = limited(request);
  if (lim) return lim;
  const q = params(request, ["net", "pool"]);
  if (q instanceof Response) return q;
  const net = q.get("net");
  try {
    if (!isNet(net)) throw new SourceError("not_found", "invalid network");
    return ok({ ...(await practiceCapacity(net, q.get("pool") ?? "")), attribution: ATTRIBUTION });
  } catch (e) {
    return failure(e);
  }
}
