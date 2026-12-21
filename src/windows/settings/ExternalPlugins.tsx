import { useState, type FormEvent, type ReactNode } from "react";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsRow } from "../../components/settings/SettingsRow";
import { SettingsInput } from "../../components/settings/SettingsInput";
import { SettingsLinkButton } from "../../components/settings/SettingsLinkButton";
import { SettingsToggleRow } from "../../components/settings/SettingsToggleRow";
import { refreshPlugins, usePlugins } from "../../features/plugins/usePlugins";
import { importBundle, inspectBundle, pluginAccount, setPluginEnabled, uninstallPlugin,
  type AccountChallenge, type BundlePreview, type PluginInbox } from "../../features/plugins/api";
import { useLocale, useTranslation } from "../../i18n";
import { openStandaloneSettingsWindow } from "./api";
import "./ExternalPlugins.css";

function AccountForm({ id, inbox }: { id: string; inbox?: PluginInbox }) {
  const t = useTranslation().settings.plugins;
  const [challenge, setChallenge] = useState<AccountChallenge | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const perform = async (operation: "captcha" | "login" | "logout", fields?: Record<string, string>) => {
    setBusy(true);
    setError("");
    try {
      setChallenge(await pluginAccount(id, operation, fields));
      await refreshPlugins();
    } catch (e) {
      setError(String(e));
      if (operation === "login") setChallenge(await pluginAccount(id, "captcha").catch(() => null));
    } finally { setBusy(false); }
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    e.currentTarget.reset();
    void perform("login", { username: String(data.get("username") ?? ""), password: String(data.get("password") ?? ""),
      uuid: challenge?.uuid ?? "", code: String(data.get("code") ?? "") });
  };
  return <>
    <SettingsRow title={inbox?.status || t.account} control={<SettingsLinkButton disabled={busy}
      onClick={() => { if (challenge) setChallenge(null); else void perform(inbox?.signedIn ? "logout" : "captcha"); }}>
      {challenge ? t.cancel : inbox?.signedIn ? t.logout : t.login}
    </SettingsLinkButton>} />
    {challenge && <form className="external-plugins__form" onSubmit={submit} autoComplete="off">
      <SettingsInput name="username" required aria-label={t.account} placeholder={t.account} maxLength={128} />
      <SettingsInput name="password" required aria-label={t.password} placeholder={t.password} type="password" maxLength={256} />
      {challenge.captchaEnabled && <>
        <SettingsInput name="code" required aria-label={t.code} placeholder={t.code} maxLength={16} />
        <button type="button" disabled={busy} aria-label={t.refresh} onClick={() => void perform("captcha")}>
          <img src={`data:image/png;base64,${challenge.img}`} alt={t.refresh} />
        </button>
      </>}
      <button className="settings-link-button" type="submit" disabled={busy}>{t.login}</button>
    </form>}
    {error && <p role="alert" className="plugins-settings__error">{error}</p>}
  </>;
}

/** Local signing identities and device accounts stay separate from the market and sync settings. */
export function ExternalPlugins({ embedded = false, search }: { embedded?: boolean; search?: ReactNode }) {
  const { registry, live } = usePlugins();
  const t = useTranslation().settings.plugins;
  const lang = useLocale().locale === "zh-CN" ? "zh-CN" : "en";
  const [offer, setOffer] = useState<BundlePreview | null>(null);
  const [key, setKey] = useState("");
  const [remove, setRemove] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const work = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await fn(); await refreshPlugins(); }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  };
  // Bundle selection and account entry are owned by the settings window.
  if (embedded) return <section className="settings-section settings-section--list external-plugins">
    <SettingsGroup title={t.externalTitle} action={<div className="external-plugins__actions">
      {search}
      <SettingsLinkButton disabled={busy}
        onClick={() => void work(() => openStandaloneSettingsWindow("plugins"))}>{t.openSettings}</SettingsLinkButton>
    </div>}>
      {error && <p role="alert" className="plugins-settings__error">{error}</p>}
    </SettingsGroup>
  </section>;
  const open = () => void work(async () => {
    setKey("");
    setOffer(null);
    setOffer(await inspectBundle());
  });
  const confirm = () => void work(async () => {
    if (!offer) return;
    await importBundle(offer.digest, offer.previousVersion ? offer.fingerprint : key);
    setOffer(null);
    setKey("");
  });
  return <section className="settings-section settings-section--list external-plugins">
    <SettingsGroup title={t.externalTitle} action={<div className="external-plugins__actions">
      {search}
      <SettingsLinkButton disabled={busy} onClick={open}>{t.selectBundle}</SettingsLinkButton>
    </div>}>
      {offer && <div className="external-plugins__review">
        <SettingsRow title={offer.manifest.name[lang]} description={offer.manifest.description[lang]} />
        <p>{offer.manifest.id} · {offer.previousVersion && offer.previousVersion + " → "}{offer.manifest.version}</p>
        <p>{t.permissions} · {offer.manifest.permissions.map(p => t.permission[p] ?? p).join(" / ")}</p>
        <p>{t.trust}</p>
        {offer.previousVersion ? <code>{offer.fingerprint}</code> :
          <SettingsInput monospace aria-label={t.fingerprint} placeholder={t.fingerprint} value={key} onChange={e => setKey(e.target.value)} />}
        <div className="plugins-settings__actions">
          <SettingsLinkButton disabled={busy} onClick={() => setOffer(null)}>{t.cancel}</SettingsLinkButton>
          <SettingsLinkButton disabled={busy || (!offer.previousVersion && !/^[a-f0-9]{64}$/i.test(key.trim()))} onClick={confirm}>
            {offer.previousVersion ? t.update : t.install}
          </SettingsLinkButton>
        </div>
      </div>}
      {Object.keys(registry.external ?? {}).map(id => {
        const p = registry.installed[id];
        if (!p) return null;
        const account = p.manifest.permissions.includes("account");
        return <div key={id}>
          <SettingsRow title={p.manifest.name[lang]} description={p.manifest.version + " · " + (t.status[live[id]?.status ?? "stopped"] ?? "")}
            control={<span className="plugins-settings__actions">
              {remove === id && <SettingsLinkButton onClick={() => setRemove("")}>{t.cancel}</SettingsLinkButton>}
              <SettingsLinkButton tone={remove === id ? "danger" : "accent"} disabled={busy} onClick={() => {
                if (remove !== id) { setRemove(id); return; }
                void work(async () => { await uninstallPlugin(id); setRemove(""); });
              }}>{t.uninstall}{remove === id && "?"}</SettingsLinkButton>
            </span>} />
          <SettingsToggleRow title={t.enabled} checked={p.enabled} disabled={busy}
            onChange={enabled => void work(() => setPluginEnabled(id, enabled))} />
          {p.enabled && account && <AccountForm key={p.manifest.version} id={id} inbox={live[id]?.inbox} />}
        </div>;
      })}
      {error && <p role="alert" className="plugins-settings__error">{error}</p>}
    </SettingsGroup>
  </section>;
}
