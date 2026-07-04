import { useState, useMemo } from "react";
import type { Reward, RewardClaim, Kid, ChoreLog, Chore, Grade } from "@/lib/chores-types";
import { choresApi } from "@/lib/chores-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Trash2, X, History } from "lucide-react";
import { toast } from "sonner";
import { KidAvatar } from "@/components/KidAvatar";

const REWARD_EMOJIS = ["🎁", "🍕", "🎮", "📱", "🍦", "🎬", "⚽", "🎨", "🏊", "💵"];

/** Earned points (chores + grades) for a kid up to and including a timestamp */
function earnedPointsUpTo(kidId: string, cutoff: Date, logs: ChoreLog[], chores: Chore[], grades: Grade[]): number {
  const choreMap = new Map(chores.map((c) => [c.id, c]));
  const chorePts = logs
    .filter((l) => l.kidId === kidId && !l.undoneAt && !l.choreId.startsWith("grade_") && new Date(l.completedAt) <= cutoff)
    .reduce((sum, l) => {
      const base = choreMap.get(l.choreId)?.points ?? l.points ?? 0;
      const mult = l.bonusMultiplier || 1;
      const early = l.earlyBonusEarned || 0;
      return sum + base * mult + early;
    }, 0);
  const gradePts = (grades || [])
    .filter((g) => g.kidId === kidId && new Date(g.date) <= cutoff)
    .reduce((s, g) => s + (g.pointsAwarded || 0), 0);
  return chorePts + gradePts;
}

export function RewardsTab({ data, refresh, showAdd, setShowAdd }: any) {
  const [title, setTitle] = useState("");
  const [icon, setIcon] = useState("🎁");
  const [cost, setCost] = useState(50);

  return (
    <>
      <h2 className="text-xl font-semibold">Rewards ({(data.rewards || []).length})</h2>

      {showAdd && (
        <Card>
          <CardContent className="p-4 space-y-4">
            <div>
              <Label className="text-sm font-medium">Icon</Label>
              <div className="flex gap-1.5 mt-1 flex-wrap">
                {REWARD_EMOJIS.map((e) => (
                  <button key={e} onClick={() => setIcon(e)}
                    className={`text-xl p-1.5 rounded min-w-[40px] min-h-[40px] flex items-center justify-center ${icon === e ? "bg-primary/20 ring-2 ring-primary" : ""}`}>
                    {e}
                  </button>
                ))}
              </div>
            </div>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Pizza night" className="h-12 text-base" />
            <div>
              <Label className="text-sm font-medium">Points cost</Label>
              <Input type="number" min={1} value={cost} onChange={(e) => setCost(+e.target.value)} className="mt-1 h-12 text-base" />
            </div>
            <div className="flex gap-2">
              <Button className="flex-1 h-12 text-base" onClick={async () => {
                if (!title.trim()) return;
                await choresApi.addReward({ title: title.trim(), icon, pointsCost: cost });
                setTitle(""); setShowAdd(false); refresh();
                toast.success("Reward added");
              }}>Add Reward</Button>
              <Button variant="outline" className="h-12 px-4" onClick={() => setShowAdd(false)}><X className="w-5 h-5" /></Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="space-y-2">
        {(data.rewards || []).map((reward: Reward) => (
          <Card key={reward.id}>
            <CardContent className="p-4 flex items-center gap-3 min-h-[64px]">
              <span className="text-2xl">{reward.icon}</span>
              <div className="flex-1">
                <div className="font-semibold text-base">{reward.title}</div>
                <div className="text-[15px] text-muted-foreground">{reward.pointsCost} points</div>
              </div>
              <Button variant="outline" size="icon" className="h-11 w-11 text-destructive" onClick={async () => {
                await choresApi.deleteReward(reward.id);
                refresh();
                toast.success("Reward deleted");
              }}>
                <Trash2 className="w-5 h-5" />
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <PointsSummary data={data} />

      <ClaimHistory data={data} refresh={refresh} />
    </>
  );
}

function PointsSummary({ data }: any) {
  const kids: Kid[] = data.kids || [];
  const rewards: Reward[] = data.rewards || [];
  const logs: ChoreLog[] = data.logs || [];
  const chores: Chore[] = data.chores || [];
  const grades: Grade[] = data.grades || [];
  const claims: RewardClaim[] = data.rewardClaims || [];
  const rewardMap = new Map(rewards.map((r) => [r.id, r]));

  const now = new Date();

  const summary = useMemo(() => {
    return kids.map((kid) => {
      const kidClaims = claims
        .filter((c) => c.kidId === kid.id)
        .sort((a, b) => new Date(a.claimedAt).getTime() - new Date(b.claimedAt).getTime());

      let totalSpent = 0;
      let afterLatestClaim = 0;
      kidClaims.forEach((c) => {
        const cost = rewardMap.get(c.rewardId)?.pointsCost ?? 0;
        const earned = earnedPointsUpTo(kid.id, new Date(c.claimedAt), logs, chores, grades);
        totalSpent += cost;
        afterLatestClaim = earned - totalSpent;
      });

      const currentEarned = earnedPointsUpTo(kid.id, now, logs, chores, grades);
      const currentPoints = currentEarned - totalSpent;

      return {
        kid,
        currentPoints,
        afterLatestClaim: kidClaims.length > 0 ? afterLatestClaim : currentPoints,
      };
    });
  }, [kids, claims, rewardMap, logs, chores, grades]);

  if (kids.length === 0) return null;

  return (
    <div className="mt-2 space-y-2">
      <h2 className="text-xl font-semibold">Points</h2>
      <div className="grid grid-cols-2 gap-2">
        {summary.map(({ kid, currentPoints, afterLatestClaim }) => (
          <Card key={kid.id}>
            <CardContent className="p-3 space-y-1">
              <div className="flex items-center gap-2">
                <KidAvatar kid={kid} size={20} />
                <span className="font-semibold text-base">{kid.name}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Current</span>
                <span className="font-semibold">{currentPoints}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">After last claim</span>
                <span className="font-semibold text-primary">{afterLatestClaim}</span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

function ClaimHistory({ data, refresh }: any) {
  const kids: Kid[] = data.kids || [];
  const rewards: Reward[] = data.rewards || [];
  const logs: ChoreLog[] = data.logs || [];
  const chores: Chore[] = data.chores || [];
  const grades: Grade[] = data.grades || [];
  const claims: RewardClaim[] = data.rewardClaims || [];
  const rewardMap = new Map(rewards.map((r) => [r.id, r]));
  const kidMap = new Map(kids.map((k) => [k.id, k]));

  // Sort chronologically to compute running balance per kid
  const byKid = new Map<string, RewardClaim[]>();
  [...claims]
    .sort((a, b) => new Date(a.claimedAt).getTime() - new Date(b.claimedAt).getTime())
    .forEach((c) => {
      const list = byKid.get(c.kidId) || [];
      list.push(c);
      byKid.set(c.kidId, list);
    });

  type Enriched = RewardClaim & { before: number; after: number; cost: number; rewardTitle: string; rewardIcon: string };
  const enriched: Enriched[] = [];
  byKid.forEach((list, kidId) => {
    let spent = 0;
    list.forEach((c) => {
      const reward = rewardMap.get(c.rewardId);
      const cost = reward?.pointsCost ?? 0;
      const earned = earnedPointsUpTo(kidId, new Date(c.claimedAt), logs, chores, grades);
      const before = earned - spent;
      spent += cost;
      const after = earned - spent;
      enriched.push({
        ...c,
        before,
        after,
        cost,
        rewardTitle: reward?.title ?? "Deleted reward",
        rewardIcon: reward?.icon ?? "🎁",
      });
    });
  });

  // Show newest first
  enriched.sort((a, b) => new Date(b.claimedAt).getTime() - new Date(a.claimedAt).getTime());

  return (
    <div className="mt-6 space-y-2">
      <h2 className="text-xl font-semibold flex items-center gap-2">
        <History className="w-5 h-5" />
        Claim history ({enriched.length})
      </h2>
      {enriched.length === 0 && (
        <div className="text-sm text-muted-foreground">No rewards claimed yet.</div>
      )}
      {enriched.map((c) => {
        const kid = kidMap.get(c.kidId);
        return (
          <Card key={c.id}>
            <CardContent className="p-3 flex items-center gap-3">
              <span className="text-2xl">{c.rewardIcon}</span>
              <div className="flex-1 min-w-0">
                <div className="font-medium truncate">{c.rewardTitle}</div>
                <div className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                  {kid && <KidAvatar kid={kid} size={16} />}
                  <span>{kid?.name ?? "Unknown"}</span>
                  <span>·</span>
                  <span>{new Date(c.claimedAt).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" })}</span>
                </div>
              </div>
              <div className="text-right text-xs leading-tight">
                <div className="text-muted-foreground">Had <span className="text-foreground font-semibold">{c.before}</span></div>
                <div className="text-destructive">−{c.cost} pts</div>
                <div className="text-muted-foreground">Left <span className="text-primary font-semibold">{c.after}</span></div>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
