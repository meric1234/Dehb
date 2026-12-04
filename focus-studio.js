/* =====================================================================
Odak Not — focus-studio.css
8 Arayüz Teması (Obsidian, AMOLED, Zümrüt, Kehribar, Siber, Nord,
Klasik Kağıt, Sıcak Sepya) ile Tam Uyumlu Yüzen Odak Stüdyosu Stilleri
===================================================================== */
:root {
--bg-primary: #0B0E14;
--bg-secondary: #121722;
--surface-glass: rgba(18, 23, 34, 0.88);
--border-subtle: rgba(255, 255, 255, 0.11);
--text-main: #F1F5F9;
--text-muted: #94A3B8;
--accent-indigo: #6366F1;
--accent-cyan: #22D3EE;
--accent-emerald: #10B981;
--shadow-studio: 0 14px 34px rgba(0, 0, 0, 0.46);
}
[data-theme="amoled"] {
--bg-primary: #000000;
--bg-secondary: #0A0A0D;
--surface-glass: rgba(8, 8, 12, 0.92);
--border-subtle: rgba(255, 255, 255, 0.14);
}
[data-theme="emerald"] {
--bg-primary: #051612;
--bg-secondary: #09221C;
--surface-glass: rgba(8, 28, 23, 0.9);
}
[data-theme="amber"] {
--bg-primary: #160F0B;
--bg-secondary: #211610;
--surface-glass: rgba(30, 20, 15, 0.9);
}
[data-theme="cyber"] {
--bg-primary: #0F0A1F;
--bg-secondary: #17102E;
--surface-glass: rgba(21, 14, 42, 0.9);
}
[data-theme="nord"] {
--bg-primary: #121922;
--bg-secondary: #19222E;
--surface-glass: rgba(22, 31, 43, 0.9);
}
[data-theme="paper"],
[data-theme="light"],
body.light-theme {
--bg-primary: #F8FAFC;
--bg-secondary: #FFFFFF;
--surface-glass: rgba(255, 255, 255, 0.93);
--border-subtle: rgba(15, 23, 42, 0.13);
--text-main: #0F172A;
--text-muted: #475569;
--accent-indigo: #4F46E5;
--accent-cyan: #0284C7;
--shadow-studio: 0 12px 28px rgba(15, 23, 42, 0.12);
}
[data-theme="sepia"] {
--bg-primary: #F7EFE0;
--bg-secondary: #EFE4CF;
--surface-glass: rgba(247, 239, 224, 0.94);
--border-subtle: rgba(68, 49, 28, 0.16);
--text-main: #292118;
--text-muted: #6B5B45;
--accent-indigo: #B45309;
--accent-cyan: #0F766E;
--shadow-studio: 0 12px 28px rgba(68, 49, 28, 0.14);
}
/* Yüzen Odak Stüdyosu Paneli — Üst Sağda, Alt Kalem Çubuğunu Engellemez */
#odak-studio-dock {
position: fixed;
top: 56px;
right: 14px;
z-index: 42;
display: flex;
align-items: center;
gap: 6px;
padding: 6px 10px;
background: var(--surface-glass);
border: 1px solid var(--border-subtle);
backdrop-filter: blur(18px);
-webkit-backdrop-filter: blur(18px);
border-radius: 16px;
box-shadow: var(--shadow-studio);
color: var(--text-main);
font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
font-size: 12px;
flex-wrap: wrap;
max-width: calc(100vw - 28px);
transition: opacity 0.2s ease, transform 0.2s ease, right 0.22s ease;
user-select: none;
-webkit-user-select: none;
}
/* Zen modunda dikkat dağıtmayan yarı saydam görünüm */
#app.zen #odak-studio-dock {
opacity: 0.42;
}
#app.zen #odak-studio-dock:hover,
#app.zen #odak-studio-dock:focus-within {
opacity: 1;
}
/* Daraltılmış mini hap görünümü */
#odak-studio-dock.is-collapsed .os-collapsible {
display: none !important;
}
#odak-studio-dock.is-collapsed {
padding: 5px 8px;
gap: 5px;
}
.os-grip {
border: none;
background: transparent;
color: var(--text-muted);
font-size: 12px;
letter-spacing: -1px;
padding: 2px 3px;
cursor: grab;
touch-action: none;
line-height: 1;
}
.os-grip:active {
cursor: grabbing;
}
.os-divider {
width: 1px;
height: 18px;
background: var(--border-subtle);
}
.os-tabs {
display: flex;
background: rgba(128, 128, 128, 0.14);
border-radius: 9px;
padding: 2px;
}
.os-tab {
border: none;
background: transparent;
color: var(--text-muted);
font-size: 11px;
font-weight: 600;
padding: 4px 8px;
border-radius: 7px;
cursor: pointer;
transition: 0.15s ease;
}
.os-tab.active {
background: var(--accent, var(--accent-indigo));
color: #fff;
}
#os-time-readout {
border: none;
background: transparent;
font-variant-numeric: tabular-nums;
font-size: 16px;
font-weight: 700;
letter-spacing: 0.5px;
min-width: 54px;
padding: 2px 4px;
text-align: center;
color: var(--text-main);
cursor: pointer;
border-radius: 7px;
transition: background 0.15s ease, color 0.15s ease;
}
#os-time-readout:hover {
background: rgba(128, 128, 128, 0.14);
}
#os-time-readout.is-running {
color: var(--accent-cyan);
}
.os-btn {
border: 1px solid var(--border-subtle);
background: rgba(128, 128, 128, 0.08);
color: var(--text-main);
padding: 4px 8px;
border-radius: 9px;
font-size: 11px;
font-weight: 600;
cursor: pointer;
transition: 0.15s ease;
}
.os-btn:hover {
background: rgba(99, 102, 241, 0.2);
border-color: var(--accent, var(--accent-indigo));
}
.os-btn.primary {
background: var(--accent, var(--accent-indigo));
border-color: var(--accent, var(--accent-indigo));
color: #fff;
}
.os-collapse-btn {
padding: 4px 7px;
font-size: 11px;
color: var(--text-muted);
}
#os-sound-select {
background-color: var(--bg-secondary);
color: var(--text-main);
border: 1px solid var(--border-subtle);
border-radius: 9px;
padding: 4px 8px;
font-size: 11px;
font-weight: 600;
outline: none;
cursor: pointer;
}
#os-sound-select option {
background-color: var(--bg-secondary);
color: var(--text-main);
}
#os-vol-range {
width: 56px;
height: 14px;
accent-color: var(--accent, var(--accent-indigo));
cursor: pointer;
}
#os-status-toast {
position: fixed;
top: 104px;
right: 16px;
z-index: 9995;
padding: 7px 13px;
border-radius: 12px;
background: var(--surface-glass);
border: 1px solid var(--accent-cyan);
color: var(--text-main);
font-size: 12px;
font-weight: 600;
box-shadow: var(--shadow-studio);
opacity: 0;
pointer-events: none;
transition: opacity 0.2s ease;
}
#os-status-toast.visible {
opacity: 1;
}
@media (max-width: 680px) {
#odak-studio-dock {
top: 52px;
right: 8px;
padding: 5px 8px;
gap: 4px;
max-width: calc(100vw - 16px);
}
#os-vol-range {
width: 44px;
}
}