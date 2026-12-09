import { failure, limited, ok, params } from "@/lib/http";
import { NETS, isNet } from "@/lib/nets";
import { ATTRIBUTION, SourceError, cgMode, megafilter, poolList } from "@/lib/server";

export async function GET(request: Request) {
  const lim = limited(request);
  if (lim) return lim;
  const q = params(request, ["net", "list"]);
  if (q instanceof Response) return q;
  const net = q.get("net");
  const list = q.get("list") === "new" ? "new" : "trending";
  try {
    // "all": the megafilter across every chain (paid plan); otherwise one chain's trending or new list.
    if (net === "all") {
      const pools = await megafilter(NETS);
      if (pools === null) return ok({ net, list, pools: [], reason: "all chains at once needs a paid CoinGecko plan", mode: cgMode(), attribution: ATTRIBUTION });
      return ok({ net, list: "trending", pools, mode: cgMode(), attribution: ATTRIBUTION });
    }
    if (!isNet(net)) return failure(new SourceError("not_found", "invalid network"));
    return ok({ net, list, pools: await poolList(net, list), mode: cgMode(), attribution: ATTRIBUTION });
  } catch (e) {
    return failure(e);
  }
}
