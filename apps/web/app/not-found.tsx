import Link from "next/link";
import { Button } from "@/components/ui/button";
import { vi } from "@/messages/vi";

export default function NotFound() {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center"
    >
      <h1 className="text-2xl font-bold">{vi.states.notFoundTitle}</h1>
      <p className="text-ink-muted">{vi.states.notFoundBody}</p>
      <Button asChild>
        <Link href="/">{vi.states.goHome}</Link>
      </Button>
    </main>
  );
}
