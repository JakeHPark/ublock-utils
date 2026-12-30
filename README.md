# ublock-utils

Custom scriptlets for [uBlock Origin](https://github.com/gorhill/uBlock) that
rewrite page content, redirect URLs, and automate small site-specific tasks.

## Install

### Manual setup

1. Open the uBlock Origin dashboard and enable **I am an advanced user** under
   **Settings**. Open the advanced settings with the gear icon beside it.
2. Set `userResourcesLocation` to the raw scriptlet URL below. If you already
   use other resource URLs, add this one separated by a space. Apply the change.

   https://raw.githubusercontent.com/JakeHPark/ublock-utils/main/ublock-utils.js

   To pin a manual installation, replace the path segment <code>main</code>
   with a full commit SHA.

3. In **My filters**, add a rule for the site you want to change. Apply the
   filter and reload the page. Either the full scriptlet name or its short alias
   works in a rule.

The examples use placeholder hostnames. For the rewrite scriptlets, pass plain
text for a literal match or use a JavaScript regex in
<code>/pattern/flags</code> form. Use <code>g</code> in a regex to replace all
matches and <code>$1</code> to insert the first capture group. A pattern
starting with <code>/</code> must be a valid regex literal. Invalid patterns
skip the rule. An empty replacement removes the matched text.

See the [uBlock Origin advanced settings documentation](https://github.com/gorhill/uBlock/wiki/Advanced-settings#userresourceslocation)
for more resource loading and caching. To ensure the scriptlet remains loaded even after the cache gets purged, or to ensure that it loads immediately on startup, also set `autoUpdateAssetFetchPeriod`, `autoUpdateDelayAfterLaunch` and `autoUpdatePeriod` to `1`. This is especially relevant on Android. On Android, you may also need to enable the logger by adding `+logger` to `uiPopupConfig`.

### Nix with Home Manager

Add the flake input:

~~~nix
inputs.ublock-utils.url = "github:JakeHPark/ublock-utils";
~~~

Import the module in your Home Manager configuration, with the flake inputs in
scope:

~~~nix
{
  imports = [ inputs.ublock-utils.homeModules.default ];
  ublock-utils.enable = true;
}
~~~

The module configures uBlock Origin in every Firefox profile declared through
Home Manager. Keep Firefox and uBlock Origin in your existing configuration.
Home Manager manages the extension's settings storage when this module is
enabled, so declare any uBlock settings you want to keep.

The module enables advanced-user mode and points uBlock Origin at
`ublock-utils.js`. It sets the three update values to `1` by default.
Set `ublock-utils.forceImmediateUpdate = false;` to leave those update values
to uBlock Origin or your own configuration.

The module uses the same commit SHA as the locked flake input in the raw GitHub
URL. Updating the input updates the scriptlet resource with it. For an
uncommitted local checkout, set the profile's
<code>extensions.settings."uBlock0@raymondhill.net".settings.hiddenSettings.userResourcesLocation</code>
to a URL serving your test copy.

## Scriptlets

### replace-in-title (rit)

<code>replace-in-title, find, replacement</code>

Rewrites matching text in the tab title once the DOM is ready and reapplies the
rule when the page changes its title. Omit the replacement to remove the match.

<pre>
example.com##+js(rit, / - Example$/, )
</pre>

### replace-in-attr (ria)

<code>replace-in-attr, selector, attributeNamePattern, find, replacement</code>

Rewrites existing attributes on elements matched by the CSS selector. Match
attribute names with plain text or a regex. The rule also handles elements
added later and attributes changed by the page. The selector defaults to
<code>*</code> when left empty. The attribute name pattern and search text are
required.

<pre>
example.com##+js(ria, a, /^href$/, /[?]utm_source=[^&#]+$/, )
</pre>

This removes a trailing <code>utm_source</code> query parameter from a link
when it is the first query parameter and no fragment follows it.

### redirect-url (ru)

<code>redirect-url, find, replacement</code>

Matches against the full URL, including its query string and fragment. The
scriptlet redirects on the initial load and checks for later URL changes on
single-page sites. It replaces the current browser history entry.

<pre>
example.com##+js(ru, /^https:\/\/example\.com\/([?#].*)?$/, https://example.com/home$1)
</pre>

This redirects the site root to <code>/home</code> while retaining the query
string or fragment. Anchor the pattern so it excludes the destination.

### click-once-per-url (copu)

<code>click-once-per-url, selector, when, expirySeconds</code>

Clicks the first matching enabled element. If it appears later, the scriptlet
retries as the page changes. The cooldown is tracked in session storage by
selector, origin, and pathname. Query strings and fragments share the same
cooldown, and the element can be clicked again after the cooldown expires.

<code>when</code> accepts <code>loading</code>, <code>interactive</code> (the
default), or <code>complete</code>. The cooldown defaults to 10 seconds. Set it
to <code>0</code> to allow repeated clicks.

<pre>
example.com##+js(copu, button.dismiss-banner, interactive, 30)
</pre>

### replace-in-node-text (rint)

<code>replace-in-node-text, selector, find, replacement, mode</code>

Rewrites text nodes inside elements matched by the CSS selector, leaving the
HTML structure in place. By default it includes descendant text nodes and skips
text directly inside <code>script</code>, <code>style</code>, <code>noscript</code>,
and <code>textarea</code> elements. Pass <code>direct</code> to rewrite only
immediate text children of each selected element. The rule reapplies when nodes
are added or text changes.

<pre>
example.com##+js(rint, .post-title, /^\(\d+\)\s*/, )
example.com##+js(rint, .card, /Sponsored by /, , direct)
</pre>

### hide-until-dom-settled (huds)

<code>hide-until-dom-settled, delay, maxWait, requiredSelector</code>

Temporarily hides the page until DOM changes pause for <code>delay</code>
milliseconds (default 300) or <code>maxWait</code> milliseconds have elapsed
since hiding (default 3000). If <code>requiredSelector</code> is set, the page
stays visible until a matching element appears. The scriptlet checks again on
single-page navigation.

<pre>
example.com##+js(huds, 150, 1000, .article-body)
</pre>

### force-set-cookie (fsc)

<code>force-set-cookie, name, value, expiry, path, option, value, ...</code>

Sets a Secure cookie via <code>document.cookie</code>. The expiration can be
<code>1day</code>, <code>1year</code>, or a signed number of seconds from now.
Leave it empty for a session cookie. The default path is <code>/</code>.
Pass an absolute path such as <code>/preferences</code> to scope the cookie to
that path, or <code>none</code> to let the browser choose its default path.

The value supports <code>$now$</code> (Unix time in milliseconds),
<code>$currentDate$</code> (UTC date string), and <code>$currentISODate$</code>
(ISO 8601 timestamp).

| Option | Behavior |
| --- | --- |
| <code>domain</code> | Sets a literal domain or matches the current hostname with a regex and uses the matched text. Omitting it sets a host-only cookie. |
| <code>reload</code> | With <code>1</code> or <code>true</code>, reloads after the new cookie value is confirmed. An unchanged value skips the reload. |
| <code>dontOverwrite</code> | With <code>1</code> or <code>true</code>, skips writing if the cookie is already visible to the page. |

<pre>
example.com##+js(fsc, display_mode, compact, 1year, /, reload, 1, dontOverwrite, 1)
</pre>

## Tests

Run <code>node --test</code> to run the regression suite. GitHub Actions also
runs it on pushes and pull requests.

## License

[MIT](LICENSE).
