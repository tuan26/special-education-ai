"use client";

import { FlaskConical } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, textLinkClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import {
  currentDemoRole,
  DEMO_ROLES,
  demoAvailable,
  setDemoRole,
  type DemoRoleKey,
} from "@/lib/students/demo-session";
import { format, vi } from "@/messages/vi";

const d = vi.students.demo;

/** Role picker for the interactive demo (synthetic builds only; renders a notice elsewhere). */
export function DemoPicker() {
  const [current, setCurrent] = useState<DemoRoleKey | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setCurrent(currentDemoRole());
    setReady(true);
  }, []);

  return (
    <main id="main" className="mx-auto flex max-w-xl flex-col gap-5 px-4 py-10">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <FlaskConical className="size-7 text-warning" aria-hidden />
        {d.title}
      </h1>
      {!ready ? null : !demoAvailable() ? (
        <Alert tone="info">{d.unavailable}</Alert>
      ) : (
        <>
          <p className="text-ink-muted">{d.intro}</p>
          {current ? <Alert tone="info">{format(d.current, { role: d.roles[current] })}</Alert> : null}
          <ul className="flex flex-col gap-2">
            {(Object.keys(DEMO_ROLES) as DemoRoleKey[]).map((key) => (
              <li key={key}>
                <Button
                  block
                  variant={current === key ? "primary" : "secondary"}
                  onClick={() => {
                    setDemoRole(key);
                    window.location.assign("/hoc-sinh");
                  }}
                >
                  {d.roles[key]}
                </Button>
              </li>
            ))}
          </ul>
          {current ? (
            <>
              <section className="flex flex-col gap-1">
                <h2 className="font-semibold">{d.statesTitle}</h2>
                <div className="flex flex-wrap gap-1">
                  {(Object.keys(d.states) as (keyof typeof d.states)[]).map((s) => (
                    <Link key={s} href={`/hoc-sinh?gia-lap=${s}`} className={textLinkClass}>
                      {d.states[s]}
                    </Link>
                  ))}
                </div>
              </section>
              <Button
                variant="ghost"
                onClick={() => {
                  setDemoRole(null);
                  setCurrent(null);
                }}
              >
                {d.exit}
              </Button>
            </>
          ) : null}
        </>
      )}
    </main>
  );
}
