import { notFound } from "next/navigation";
import { CreatorDonationExport } from "@/components/challenge/creator/creator-donation-export";
import { CREATOR_BASE_PATH, requireHostChallenge } from "@/lib/creator-access";
import { loadDonationExportView } from "@/lib/creator-data";

export const dynamic = "force-dynamic";

/** 기부 정산표 (0165). 방장이 아니거나 기부 방이 아니면 404. */
export default async function CreatorDonationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { db, challenge } = await requireHostChallenge(id, `${CREATOR_BASE_PATH}/${id}/donation`);
  const view = await loadDonationExportView(db, challenge);
  if (!view) notFound();
  return (
    <CreatorDonationExport
      challenge={challenge}
      summary={view.summary}
      rows={view.rows}
      todayKey={view.todayKey}
    />
  );
}
