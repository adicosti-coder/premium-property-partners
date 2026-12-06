import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";

export default function CalculatorMonthlyChart({ data, language }: { data: { label: string; hotel: number }[]; language: "ro" | "en" }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
        <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
        <Tooltip cursor={{ fill: "hsl(var(--muted))" }} formatter={(value: number) => [`${value.toLocaleString("ro-RO")} €`, language === "ro" ? "Venit net" : "Net income"]} contentStyle={{ background: "hsl(var(--background))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} />
        <Bar dataKey="hotel" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}