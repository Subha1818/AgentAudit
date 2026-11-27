declare module "lucide-react" {
  import * as React from "react";

  export interface LucideProps extends React.SVGProps<SVGSVGElement> {
    size?: string | number;
    color?: string;
    strokeWidth?: string | number;
    className?: string;
  }

  export type LucideIcon = React.ForwardRefExoticComponent<
    LucideProps & React.RefAttributes<SVGSVGElement>
  >;

  export const Shield: LucideIcon;
  export const ShieldAlert: LucideIcon;
  export const ArrowRight: LucideIcon;
  export const Activity: LucideIcon;
  export const Terminal: LucideIcon;
  export const Eye: LucideIcon;
  export const Lock: LucideIcon;
  export const PlayCircle: LucideIcon;
  export const AlertTriangle: LucideIcon;
  export const CheckSquare: LucideIcon;
  export const DollarSign: LucideIcon;
  export const Settings: LucideIcon;
  export const LayoutDashboard: LucideIcon;
  export const ArrowUpRight: LucideIcon;
  export const Clock: LucideIcon;
  export const CheckCircle2: LucideIcon;
  export const ChevronRight: LucideIcon;
  export const Check: LucideIcon;
  export const X: LucideIcon;
  export const TrendingUp: LucideIcon;
  export const Sliders: LucideIcon;
  export const Key: LucideIcon;
  export const Bell: LucideIcon;

  const icons: Record<string, LucideIcon>;
  export default icons;
}
