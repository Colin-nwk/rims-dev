import { useSidebar } from "@/hooks/useSidebar";
import { NavItem } from "@/types";
import { ReactNode, useEffect } from "react";
import Backdrop from "./Backdrop";
import NavigationProgress from "../components/ui/NavigationProgress";
import { preloadRoutesWhenIdle } from "@/routes/preload";
import AppSidebar from "../components/ui/AppSidebar";
import AppHeader from "../components/ui/AppHeader";
import "./main-layout.css";

export default function MainLayout({
  children,
  navItems,
  othersItems,
  logoText = "NCoS RIMS",
  logoHref = "/dashboard",
}: {
  children: ReactNode;
  navItems: NavItem[];
  othersItems: NavItem[];
  logoText?: string;
  logoHref?: string;
}) {
  const { isExpanded, isMobileOpen } = useSidebar();

  // After sign-in, download the pages in this user's menu in the background, so opening
  // them later does not wait for their code.
  // The menu lists are rebuilt on every render, so key the effect on their paths.
  const menuPaths = [...navItems, ...othersItems]
    .flatMap((item) => [
      ...(item.path ? [item.path] : []),
      ...(item.subItems ?? []).map((sub) => sub.path),
    ])
    .join("|");
  useEffect(
    () => preloadRoutesWhenIdle(menuPaths.split("|").filter(Boolean)),
    [menuPaths],
  );

  // Dynamic class for main content margin based on sidebar state
  const mainContentMargin = isMobileOpen
    ? "ml-0"
    : isExpanded
      ? "lg:ml-[256px]"
      : "lg:ml-[90px]";

  return (
    <div className="min-h-screen overflow-hidden xl:flex">
      <NavigationProgress />
      {/* Sidebar and Backdrop */}
      <AppSidebar
        navItems={navItems}
        othersItems={othersItems}
        logoText={logoText}
        logoHref={logoHref}
      />
      <Backdrop />
      {/* Main Content Area */}
      <div
        className={`flex-1 min-w-0 transition-all duration-300 ease-in-out pt-16 lg:pt-0 ${mainContentMargin}`}
      >
        {/* Header */}
        <AppHeader />
        {/* Page Content */}
        <div className="bg-linear-to-br from-slate-50 to-slate-100 p-4 md:p-6 h-full overflow-x-auto">
          {children}
        </div>
      </div>
    </div>
  );
}
