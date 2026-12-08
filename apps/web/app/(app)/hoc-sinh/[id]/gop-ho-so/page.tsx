import type { Metadata } from "next";
import { MergeScreen } from "@/components/students/merge/merge-screen";
import { viMerge } from "@/messages/vi-merge";

export const metadata: Metadata = { title: viMerge.title };

export default async function MergePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MergeScreen studentId={id} />;
}
