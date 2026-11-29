"use client";

import { useEffect, useState } from "react";
import { Scale } from "lucide-react";
import { getActiveProfile, profileSessionLockedEvent } from "@/lib/auth/profile-client";
import { GarminPersonalSettings } from "./garmin-personal-settings";

export function GarminSyncCard() {
  const profile = getActiveProfile();
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    const event = profileSessionLockedEvent();
    const lock = () => setLocked(true);
    window.addEventListener(event, lock);
    return () => window.removeEventListener(event, lock);
  }, []);

  return (
    <section className="bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-3" aria-labelledby="garmin-heading">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 shrink-0 rounded-full liquid-pill-glass grid place-items-center">
          <Scale className="w-4 h-4" aria-hidden="true" />
        </div>
        <h2 id="garmin-heading" className="text-base font-bold tracking-tight">Garmin scale sync</h2>
      </div>
      {profile && !locked
        ? <GarminPersonalSettings key={profile.id} profileId={profile.id} />
        : <p className="text-xs text-muted-foreground">Sign in to a household profile to set up Garmin sync.</p>}
    </section>
  );
}
