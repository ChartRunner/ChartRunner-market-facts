import { failure, limited, ok, params } from "@/lib/http";
import { fundingAcross } from "@/lib/server";

export async function GET(request: Request) {
  const lim = limited(request);
  if (lim) return lim;
  const q = params(request, ["base"]);
  if (q instanceof Response) return q;
  try {
    return ok(await fundingAcross(q.get("base") ?? "SOL"));
  } catch (e) {
    return failure(e);
  }
}
