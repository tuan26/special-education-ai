import type { Metadata } from "next";
import { MyChildrenView } from "@/components/students/my-children";
import { viAccess } from "@/messages/vi-access";

export const metadata: Metadata = { title: viAccess.myChildren.title };

/** "Con của tôi" (T120, FR-029): access is decided by the API (`guardian.read_my_children`, verified links only). */
export default function MyChildrenPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{viAccess.myChildren.title}</h1>
      <MyChildrenView />
    </div>
  );
}
