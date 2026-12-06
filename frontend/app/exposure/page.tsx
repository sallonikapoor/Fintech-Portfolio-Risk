"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SectorLongShort } from "@/components/exposure/sector-long-short";
import { ContributionsTab } from "@/components/exposure/contributions-tab";
import { FactorsTab } from "@/components/exposure/factors-tab";
import { ConcentrationTab } from "@/components/exposure/concentration-tab";
import { VolatilityTab } from "@/components/exposure/volatility-tab";

export default function ExposurePage() {
  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Risk &amp; Exposure</h1>
        <p className="text-xs text-muted-foreground">
          Ex-ante risk from 252 days of returns. Factor model: ETF proxies. Bond exposure via ETF proxies.
        </p>
      </div>
      <Tabs defaultValue="sector">
        <TabsList>
          <TabsTrigger value="sector">Sector exposure</TabsTrigger>
          <TabsTrigger value="concentration">Concentration</TabsTrigger>
          <TabsTrigger value="volatility">Volatility</TabsTrigger>
          <TabsTrigger value="contributions">Contributions</TabsTrigger>
          <TabsTrigger value="factors">Factors</TabsTrigger>
        </TabsList>
        <TabsContent value="sector" className="pt-2">
          <SectorLongShort />
        </TabsContent>
        <TabsContent value="concentration" className="pt-2">
          <ConcentrationTab />
        </TabsContent>
        <TabsContent value="volatility" className="pt-2">
          <VolatilityTab />
        </TabsContent>
        <TabsContent value="contributions" className="pt-2">
          <ContributionsTab />
        </TabsContent>
        <TabsContent value="factors" className="pt-2">
          <FactorsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
