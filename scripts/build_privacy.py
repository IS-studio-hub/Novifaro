#!/usr/bin/env python3
"""Builds one privacy policy page per portfolio site, plus the links to them.

Run from anywhere: python3 scripts/build_privacy.py
Writes privacy-<slug>.html, the buttons on About.html, and the entries in sitemap.xml and llms.txt.
Each site's text describes what its code does. If a site starts or stops collecting something,
change its entry in SITES, update EFFECTIVE, and run this again.
"""
import re
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://novifaro.ca"
EMAIL = "isstudio.reg@gmail.com"
EFFECTIVE = "December 26, 2026"

PAGES_HOST = ("GitHub Pages", "hosts the site. GitHub receives your IP address and browser details when you load a page, and keeps security logs.")
FONTS = ("Google Fonts", "supplies the typefaces. Google receives your IP address and browser details when they load.")
LYTICO = ("Lytico", "is a visit statistics script that the page requests from a server on Railway. On the effective date above that server was not returning the script, so no visit statistics were being collected this way. The request itself still shows the server your IP address and browser details.")
SHOWCASE = "It is a studio showcase build. It is not the brand's official website, and the brand does not operate it."
BUILD = "This policy covers only the version of the site that Novifaro hosts at the address above. Any website the brand runs itself has its own privacy policy."

# collect / use / storage: strings are paragraphs, lists are bullets. services: (name, what it does).
SITES = [
    dict(
        slug="gatorade", name="Gatorade", url="https://is-studio-hub.github.io/gatorade/", about=SHOWCASE,
        collect=["You can browse the whole site without giving your name or creating an account.",
                 "The contact form asks for a name, email address, topic, location and message, but it is a demonstration. Nothing you type is sent or saved, and the form clears itself.",
                 "Google Analytics and Google Tag Manager collect usage information when you visit:",
                 ["Pages you view and how you interact with them", "Browser, device and screen type", "Approximate location, based on your IP address", "The page or link that brought you to the site"],
                 "If you search on the store page, your search text is sent to Google Maps to draw the map."],
        use=["We use the statistics to see which pages are visited and how the build performs. We do not use them to identify you."],
        services=[PAGES_HOST, ("Google Analytics and Google Tag Manager", "measure visits."), ("Google Maps", "shows the map on the store page."),
                  ("YouTube", "plays the videos, and may set its own cookies when you play one."), FONTS, ("unpkg", "delivers a code library used by the 3D view.")],
        storage=["Google Analytics sets cookies, such as those starting with _ga, to tell visits apart. You can block or delete them in your browser settings, or use Google's Analytics opt-out browser add-on. The site still works without them."],
        retention=["We do not hold any contact form messages. Google keeps analytics data for the period set in Google Analytics."]),
    dict(
        slug="magic-spoon", name="Magic Spoon", url="https://is-studio-hub.github.io/Magic-Spoon/", about=SHOWCASE,
        collect=["You can browse the whole site without giving your name or creating an account. It has no analytics or advertising trackers.",
                 "The contact form asks for a name, email address, subject and message. When you press send, the site opens a draft in your own email app. The site does not send or save a copy, and nothing leaves your device unless you send that email yourself."],
        use=["Because the site does not receive personal information from its form, there is nothing for us to use. If you choose to email us, we use your message only to reply."],
        services=[PAGES_HOST, ("OpenStreetMap", "supplies the map images. It receives your IP address when the map loads."), FONTS],
        storage=["The site does not set cookies of its own."],
        retention=["The site does not store personal information."]),
    dict(
        slug="ozint-security", name="Ozint Security", url="https://www.ozintsecurity.com/", controller="Ozint Security Group",
        about="Novifaro built the website. Ozint Security Group (13793052 Canada Inc.) runs it, decides how personal information is used, and is responsible for it.",
        official=("https://www.ozintsecurity.com/privacy-policy", "Ozint Security Group's official privacy policy", "This page is a plain summary for visitors to our portfolio. If the two differ, Ozint's own policy applies."),
        collect=["The site's forms can collect:",
                 ["First and last name", "Email address and phone number", "The service you are interested in", "Your message"],
                 "It also collects technical and usage information, such as browser type, device information, pages visited, referral source and a city-level location based on your IP address."],
        use=["According to its own policy, Ozint uses this information to respond to inquiries, schedule appointments, prepare security assessments and quotations, provide its services, and improve its website and advertising."],
        services=[("Webflow", "hosts the website."), ("GoHighLevel", "handles inquiries and tracks visits for Ozint."), ("Google Analytics and Google Tag Manager", "measure visits."),
                  ("Meta Pixel", "measures advertising and may be used to show you more relevant ads on Facebook and Instagram."), ("YouTube", "plays video on the site."), FONTS],
        storage=["The site uses cookies and similar technologies for website functions, traffic analysis and advertising measurement. You can block or delete them in your browser settings."],
        retention=["Ozint decides how long information is kept. Its policy says that information no longer required is securely deleted or anonymized where appropriate."]),
    dict(
        slug="superlocal", name="Superlocal", url="https://is-studio-hub.github.io/superlocal/", about=BUILD,
        collect=["You can browse the whole site without giving your name or creating an account. It has no forms, no checkout, and no analytics or advertising trackers that we have added."],
        use=["We do not receive personal information from the site, so we do not use any."],
        services=[PAGES_HOST, ("Framer", "delivers images and code for the page. It receives your IP address and browser details when they load."), FONTS, ("unpkg", "delivers a code library used by the animations.")],
        storage=["We do not set cookies on this site."],
        retention=["The site does not store personal information."]),
    dict(
        slug="dahari", name="Dahari", url="https://is-studio-hub.github.io/dahari/", about=BUILD,
        official=("https://is-studio-hub.github.io/dahari/privacy.html", "the Hebrew privacy policy on the site", "It explains how Dahari handles inquiries under Israeli privacy law."),
        collect=["You can browse projects and properties without giving your name or creating an account.",
                 "The contact form asks for your name, phone number, email address, topic and message, and for your consent. When you submit it, the site opens a draft in your own email app, addressed to Dahari. The site does not save a copy, and nothing is sent unless you send that email yourself.",
                 "The site also links to WhatsApp. If you message Dahari there, WhatsApp's own privacy policy applies."],
        use=["If you email or message Dahari, Dahari receives your details and uses them to answer you. Novifaro does not receive them through the site."],
        services=[PAGES_HOST, LYTICO, FONTS, ("jsDelivr and Webflow", "deliver code libraries and media files.")],
        storage=["The accessibility menu saves your choices, such as text size or contrast, in your browser's local storage so they stay on between pages. They are not sent to us. Clearing your browser data removes them."],
        retention=["The site does not store contact details. Dahari decides how long it keeps the emails and messages it receives."]),
    dict(
        slug="lonely-ghost", name="Lonely Ghost", url="https://is-studio-hub.github.io/AIweb/", about=BUILD,
        collect=["You can look around without creating an account. The features below collect information when you use them:",
                 ["Chat: the messages you type to Max, the AI shopping associate", "Voice: a recording of your question, if you tap the microphone and allow access", "Bag: the products, sizes and quantities you add", "Checkout: your contact details, delivery address and order", "Call me: your name, email address and phone number, with the time and your IP address"],
                 "Max is an AI, not a person. Please do not share payment card numbers, passwords or other sensitive information in the chat."],
        use=["We use this information to answer your questions, recommend products, keep your bag, handle orders and call-back requests, and prevent misuse. Your IP address is also used to limit repeated requests.",
             "On the effective date above, card payment and automatic phone calls were switched off. Call-me details are still saved when the form is submitted."],
        services=[PAGES_HOST, ("Railway", "hosts the server that runs the chat, bag and orders."), ("OpenAI", "receives your chat messages and voice recordings to write replies, turn speech into text and speak answers."),
                  ("Novifaro's product knowledge service", "receives factual product questions, and is also hosted on Railway."),
                  ("Stripe", "would process card payments on its own page if card payment is switched on. We would not see your card number."), ("Twilio", "would connect the phone call if automatic calls are switched on.")],
        storage=["The site saves a random session ID and your most recent 40 chat messages in your browser's local storage, so the conversation and bag are there when you return. Clearing your browser data removes them from your device."],
        retention=["Bags left unused for 30 days are deleted. Orders and call-me details are kept until we delete them or you ask us to. We do not save voice recordings on our server after your question is answered. OpenAI keeps data under its own terms."]),
    dict(
        slug="blair-and-jack", name="Blair & Jack", url="https://is-studio-hub.github.io/blairandjack/", about=BUILD,
        collect=["You can browse the whole site without giving your name or creating an account. It has no forms, and no analytics or advertising trackers.",
                 "This build does not take orders or payments. The checkout button opens the brand's own store at blairandjack.com, and the contact link opens an email to the brand. What you share there is covered by the brand's own privacy policy."],
        use=["We do not receive personal information from the site, so we do not use any."],
        services=[PAGES_HOST, FONTS],
        storage=["The site does not set cookies of its own."],
        retention=["The site does not store personal information."]),
    dict(
        slug="sewer-squad", name="Sewer Squad", url="https://is-studio-hub.github.io/theplumber/en", about=BUILD,
        collect=["The site is a conversation with Robby, an AI assistant. Robby is not a person. Depending on what you share, the conversation can include:",
                 ["Your name, phone number and email address", "Your city and address", "The plumbing problem, its urgency and the type of property", "The appointment time you prefer", "The messages in the conversation"],
                 "If you use the microphone, your browser's own speech recognition turns your voice into text. Depending on your browser, its maker (for example Google or Apple) may process the audio.",
                 "Please do not share payment details, passwords or other sensitive information in the chat."],
        use=["The details are used to answer you, suggest a service or price, and prepare a quote or booking summary.",
             "In this hosted build, the leads and appointments are saved only in your own browser. They are not sent to Novifaro or to Sewer Squad, so a booking made here does not schedule a real visit. For real help, contact Sewer Squad directly."],
        services=[PAGES_HOST, ("Pollinations", "is an AI text service that writes some of Robby's answers. It receives your question, recent messages, and the details you have already given, which can include your name and contact information."),
                  ("ResponsiveVoice", "turns Robby's replies into speech, so it receives the text of those replies."), ("Cloudflare", "may run the server that passes chat and voice requests along.")],
        storage=["Your browser's local storage keeps your conversations, leads and appointments, which also fill the demo dashboard on the same device, along with your cookie choice. Session storage keeps the current conversation until you close the tab. Anyone who uses the same browser could see this information."],
        retention=["Information saved in your browser stays there until you clear your browser data. We cannot see it or delete it for you. Pollinations and ResponsiveVoice keep data under their own terms."]),
    dict(
        slug="tel-aviv", name="Tel Aviv", url="https://is-studio-hub.github.io/TelAviv/", about="Novifaro created and runs this site, a 3D guide to a week in Tel Aviv called Dizengoff 23.",
        collect=["You can use the whole guide without giving your name or creating an account. It has no forms, and it does not ask for your location. Weather, sunset and holiday details are always for Tel Aviv."],
        use=["We do not receive personal information you type in, because there is nowhere to type it. Technical information is used only to deliver the site."],
        services=[PAGES_HOST, ("Open-Meteo", "supplies sunrise and sunset times. It receives your IP address with the request."), ("Hebcal", "supplies Jewish calendar dates. It receives your IP address with the request."), LYTICO, FONTS],
        storage=["The site does not set cookies of its own."],
        retention=["The site does not store personal information."]),
    dict(
        slug="dooogs", name="Dooogs!", url="https://is-studio-hub.github.io/dooogs/en", about="Novifaro created and runs this site, an AI guide to dogs.",
        collect=["You do not need an account. The site handles the questions you type or say to the poodle host, who is an AI and not a person.",
                 "If you use the microphone, your browser's own speech recognition turns your voice into text. Depending on your browser, its maker (for example Google or Apple) may process the audio.",
                 "Please do not include personal or sensitive information in your questions. Answers are general information and do not replace advice from a veterinarian."],
        use=["Your questions are used to write an answer and, if sound is on, to speak it."],
        services=[PAGES_HOST, ("Pollinations", "is an AI text service that receives your questions and recent messages to write answers."), ("Cloudflare", "may run the server that passes chat and voice requests along."),
                  ("Text-to-speech services from Google or ResponsiveVoice", "turn replies into speech, so they may receive the text of those replies."), LYTICO],
        storage=["Your browser's local storage keeps your cookie choice, and session storage remembers small display settings, such as a banner you closed, until you close the tab."],
        retention=["We do not keep a record of your conversations. The AI and speech services keep data under their own terms."]),
    dict(
        slug="ava", name="Ava", url="https://is-studio-hub.github.io/ava/", about="Novifaro created and runs Ava, a browser studio for moving type.",
        collect=["You can view the homepage without an account. If you create one, we collect:",
                 ["Your name and email address", "Your password, stored only as a secure hash that we cannot read", "Your plan, the number of saves you have used, and your billing status", "The pieces you save, including their titles, text, settings, images and video recordings"],
                 "If you buy a plan, Stripe collects your payment details on its own page. We receive your customer and subscription IDs, not your card number."],
        use=["We use this information to:", ["Create your account and confirm your email address", "Save your work and show it in your library", "Make embeds work on the sites where you place them", "Apply the limits of your plan and manage billing", "Answer you when you contact us"],
             "A saved piece can be viewed by anyone who has its embed link. Please do not put private information in a piece you plan to share."],
        services=[PAGES_HOST, ("Railway", "hosts the Ava server."), ("MongoDB Atlas", "stores accounts, saved pieces and recordings."), ("Stripe", "processes payments."), ("Google (Gmail) or Resend", "sends the verification email."), FONTS, ("jsDelivr", "delivers code libraries.")],
        storage=["A sign-in cookie called ava_token, and a copy in your browser's local storage, keep you signed in for up to 14 days. Local storage also remembers your latest studio settings. These are needed for the site to work, and we do not use advertising cookies."],
        retention=["We keep your account while it is open. When you delete a piece, its embed stops working and its video file is deleted. A record of the piece stays in our database, hidden, until it is removed.",
                   "To close your account and have your information deleted, email us from the address on the account."]),
    dict(
        slug="oil-and-water", name="Oil + Water", url="https://is-studio-hub.github.io/oilandwaterbk/index.html", about=SHOWCASE,
        collect=["You can browse the whole site without giving your name or creating an account. It has no analytics or advertising trackers.",
                 "The newsletter and contact forms are demonstrations. Nothing you type in them is sent or saved. This build does not take payments.",
                 "The site includes a copy of the brand's own privacy policy as part of the design. That text describes the brand's real store, not this build."],
        use=["We do not receive personal information from the site, so we do not use any."],
        services=[PAGES_HOST, FONTS],
        storage=["The site does not set cookies of its own."],
        retention=["The site does not store personal information."]),
    dict(
        slug="3d-portfolio", name="3D Portfolio", url="https://is-studio-hub.github.io/3d-portfolio/", about="Novifaro created and runs this site, our studio portfolio as a small open world.",
        collect=["You can play and explore without giving your name or creating an account. The site has no forms, and no analytics or advertising trackers.",
                 "If you email us from the contact island, we receive your email address and whatever you write."],
        use=["If you email us, we use your message only to reply and discuss your project."],
        services=[PAGES_HOST],
        storage=["Your browser's local storage keeps your game settings and progress on your device. They are not sent to us. Clearing your browser data resets them."],
        retention=["The site itself does not store personal information. We keep emails for as long as we need them to deal with your request."]),
    dict(
        slug="rumors", name="Rumors", url="https://rumors-production.up.railway.app/", about="Novifaro created and runs Rumors, a site of celebrity stories set around Toronto. Most are invented and labelled as fiction.",
        collect=["You can read without an account. We collect information when you take part:",
                 ["Comments: the name you enter and your comment", "Send us a rumor: who and where, when it happened, your story, and an optional voice recording, photo, name and email address"],
                 "To count each reader once per day and limit spam, we turn your IP address and browser type into a scrambled code that changes every day. We do not store your IP address itself in our database."],
        use=["We use this information to:", ["Publish and moderate comments", "Review tips, and edit and publish the ones we approve", "Contact you about a tip, if you gave an email address", "Rank stories by reader activity and prevent abuse"],
             "Your comment and the name you enter are public. If we publish your tip, the name you gave may appear with it. Leave the name blank to stay anonymous. We never publish your email address. Voice recordings are private and only our editors can hear them. A photo you send may be published with the story."],
        services=[("Railway", "hosts the site, its database and uploaded files. It receives your IP address when you load a page."),
                  ("OpenAI or Anthropic", "may help draft an article from an approved tip. The provider receives the story details and the name you gave, but not your email address or voice recording.")],
        storage=["The site does not set cookies for readers. Only our editors get a sign-in cookie. There are no advertising or outside analytics trackers."],
        retention=["Comments and tips, including recordings and photos, are kept until we delete them or you ask us to. Location data hidden inside photos is removed when they are uploaded."],
        rights_extra="If a story or comment is about you and you want it corrected or removed, email us with the link."),
]


def blocks(items):
    out = []
    for it in items:
        out.append("<ul>\n" + "\n".join(f"            <li>{escape(x, quote=False)}</li>" for x in it) + "\n          </ul>" if isinstance(it, list) else f"<p>{escape(it, quote=False)}</p>")
    return "\n          ".join(out)


def page(s, template):
    name, who = escape(s["name"], quote=False), s.get("controller", "Novifaro")
    ours = who == "Novifaro"
    link = f'<a href="{s["url"]}" target="_blank" rel="noopener noreferrer">{s["url"].split("//")[1].rstrip("/")}</a>'
    official = ""
    if "official" in s:
        href, label, note = s["official"]
        official = f'\n      <p class="policy-intro">See also <a href="{href}" target="_blank" rel="noopener noreferrer">{escape(label, quote=False)}</a>. {escape(note, quote=False)}</p>'
    services = "<ul>\n" + "\n".join(f"            <li><strong>{escape(n, quote=False)}</strong> {escape(d, quote=False)}</li>" for n, d in s["services"]) + "\n          </ul>"
    contact = (f'<p>Send questions, requests or complaints about this site to:</p>\n          <p>\n            Privacy Officer<br>\n            Novifaro, {name}<br>\n            Ontario, Canada<br>\n            Email: <a href="mailto:{EMAIL}">{EMAIL}</a>\n          </p>' if ours else
               f'<p>For questions or requests about information collected on the website, contact Ozint Security Group\'s Privacy Officer at <a href="mailto:contact@ozsecuritygroup.com">contact@ozsecuritygroup.com</a>.</p>\n          <p>For questions about this page, email Novifaro at <a href="mailto:{EMAIL}">{EMAIL}</a>.</p>')
    seller = "We do not sell or rent personal information." if ours else "Ozint states that it does not sell personal information."
    rights = [f"Depending on where you live, you may have the right to:",
              ["See the personal information held about you", "Correct information that is wrong", "Ask for information to be deleted", "Withdraw your consent", "Make a complaint to a privacy regulator, such as the Office of the Privacy Commissioner of Canada"],
              f"To make a request, contact {who} using the details below. We may need to confirm your identity first." if ours else f"To make a request, contact {who} using the details below."]
    if "rights_extra" in s:
        rights.append(s["rights_extra"])
    sections = [
        ("Information collected", blocks(s["collect"])),
        ("How it is used", blocks(s["use"])),
        ("Services that receive information", f"<p>The site relies on these services, which handle information under their own privacy policies:</p>\n          {services}\n          <p>{seller} Information may also be disclosed when the law requires it, or to protect people's safety and rights.</p>"),
        ("Cookies and browser storage", blocks(s["storage"])),
        ("How long information is kept", blocks(s["retention"])),
        ("Where information is processed", blocks(["The services above may process information in Canada, the United States or other countries, where local laws apply."])),
        ("Security", blocks(["Pages are delivered over an encrypted connection (HTTPS). No website can guarantee complete security, so please share only what is needed."])),
        ("Your rights", blocks(rights)),
        ("Children", blocks(["The site is not directed to children under 13, and we do not knowingly collect their personal information. If you believe a child has shared information, contact us and we will delete it."] if ours else ["Ozint's policy says its services are not intended for anyone under 18."])),
        ("Links and changes", blocks(["The site may link to other websites, which have their own privacy policies. We may update this page when the site or the law changes. The effective date at the top shows the latest version."])),
        ("Contact", contact),
    ]
    body = "\n\n".join(f'        <section class="policy-section" aria-labelledby="s{i}">\n          <h2 id="s{i}">{i}. {t}</h2>\n          {b}\n        </section>' for i, (t, b) in enumerate(sections, 1))
    file = f"privacy-{s['slug']}.html"
    values = dict(NAME=name, NAME_ATTR=escape(s["name"]), FILE=file, EFFECTIVE=EFFECTIVE, OFFICIAL=official, BODY=body,
                  INTRO=f"This policy explains what information the {name} website ({link}) collects and how it is used. {escape(s['about'], quote=False)}")
    html = re.sub(r"\{\{(\w+)\}\}", lambda m: values[m[1]], template)
    (ROOT / file).write_text(html, encoding="utf-8")
    return file


def replace_once(text, pattern, new, where):
    text, n = re.subn(pattern, lambda _: new, text, flags=re.S)
    if n != 1:
        raise SystemExit(f"{where}: expected one match, found {n}")
    return text


def main():
    template = (ROOT / "scripts/privacy_template.html").read_text(encoding="utf-8")
    files = [(s, page(s, template)) for s in SITES]

    about = ROOT / "About.html"
    buttons = "\n".join(f'            <a class="ut-privacy-btn" href="{f}">\n              <i class="dot" aria-hidden="true"></i>\n              {escape(s["name"], quote=False)}\n            </a>' for s, f in files)
    text = replace_once(about.read_text(encoding="utf-8"), r"<!-- privacy:start.*?<!-- privacy:end -->",
                        f"<!-- privacy:start (built by scripts/build_privacy.py) -->\n{buttons}\n            <!-- privacy:end -->", "About.html")
    about.write_text(text, encoding="utf-8")

    sitemap = ROOT / "sitemap.xml"
    text = re.sub(r"  <url>\s*<loc>[^<]*/privacy-[^<]*</loc>.*?</url>\n", "", sitemap.read_text(encoding="utf-8"), flags=re.S)
    urls = "".join(f"  <url>\n    <loc>{SITE}/{f}</loc>\n    <changefreq>yearly</changefreq>\n    <priority>0.3</priority>\n  </url>\n" for _, f in files)
    text = replace_once(text, rf"  <url>\n    <loc>{re.escape(SITE)}/blog\.html</loc>", f"{urls}  <url>\n    <loc>{SITE}/blog.html</loc>", "sitemap.xml")
    sitemap.write_text(text, encoding="utf-8")

    llms = ROOT / "llms.txt"
    text = re.sub(r"- \[[^\]]*\]\([^)]*/privacy-[^)]*\)[^\n]*\n", "", llms.read_text(encoding="utf-8"))
    text = re.sub(r"## Privacy policies\n\n+", "", text)
    lines = "".join(f"- [{s['name']}]({SITE}/{f}): Privacy policy for the {s['name']} website\n" for s, f in files)
    text = replace_once(text, r"## Blog articles\n", f"## Privacy policies\n\n{lines}\n## Blog articles\n", "llms.txt")
    llms.write_text(text, encoding="utf-8")
    print(f"{len(files)} policies written")


if __name__ == "__main__":
    main()
