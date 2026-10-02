/**
 * Central UI strings. `en` is canonical and defines the shape; `zh` (繁體中文, Taiwan)
 * must satisfy the same `Strings` type, so a missing or misspelt key is a compile error.
 * Keep user-facing copy here — never buried in JSX — so translation stays a data task.
 *
 * Each locale is written wholly in its own language. The prototype mixed scripts inline
 * ("Start trip 開始", "留守人") for a bilingual audience; the app is also for visitors who
 * read no Chinese, so English is English throughout and 中文 is Chinese throughout. The
 * one exception is the brand mark, 踏嵐, which is the name rather than a label.
 */

export const en = {
  common: {
    continue: 'Continue',
    cancel: 'Cancel',
    done: 'Done',
    close: 'Close',
    or: 'or',
    back: 'Back',
  },
  nav: {
    home: 'Home',
    trips: 'Trips',
    camera: 'Camera',
    learn: 'Learn',
    profile: 'Profile',
  },
  home: {
    brandWord: 'Talan',
    brandMark: '踏嵐',
    searchPlaceholder: 'Search trails, rivers, or trips',
    /**
     * Two, not the three that were here.
     *
     * "Following" needs a follow graph that does not exist, and "Nearby" needs
     * coordinates a report does not carry — `trail` holds a place *name*, not a
     * position. A tab that is structurally incapable of returning anything reads as a
     * broken app rather than a young one, so both come back when there is something for
     * them to show.
     */
    tabs: ['Recent', 'Mine'],
    plan: 'Plan',
    notifications: 'Notifications',
    feedEmptyTitle: 'No reports yet',
    feedEmptyBody:
      'When somebody finishes a trip and writes up what the trail was like, it appears here.',
    feedMineEmptyTitle: 'You have not written one yet',
    feedMineEmptyBody:
      'Finish a trip and Talan will offer you the chance to pass on the conditions.',
    /**
     * Home is the only screen in this app that genuinely needs a connection, so it is
     * the only one that can fail this way. Saying so is kinder than a spinner, and it
     * stops somebody concluding the app is broken when it is only this one screen.
     */
    feedErrorTitle: 'Could not load the feed',
    feedErrorBody:
      'This is the one screen that needs a connection. Your trips, tracks and maps all still work.',
    retry: 'Try again',
  },
  post: {
    safe: 'Returned safely',
    onTrail: 'on trail',
    climbed: 'climbed',
    checkIns: 'check-ins',
    headsUp: 'Heads-up:',
    useful: 'found useful',
    /** Somebody who published before choosing a name. Rare, but not an error. */
    someone: 'A Talan walker',
    /** Badge on a report that carries a line somebody else can follow. */
    route: 'Route',
    distance: 'distance',
    justNow: 'just now',
    minutesAgo: '{n}m ago',
    hoursAgo: '{n}h ago',
    daysAgo: '{n}d ago',
    /** Spoken form of the useful toggle, which is an icon and a number on screen. */
    markUseful: 'Mark this report useful',
    unmarkUseful: 'Remove your useful mark',
  },
  trips: {
    title: 'Trips',
    sub: 'What you have planned, and where you have been',
    emptyTitle: 'No trips planned',
    emptyBody: 'Plan one and Talan will watch the clock while you are out.',
    emptyPastTitle: 'Nothing here yet',
    emptyPastBody: 'Trips you finish will be kept here.',
    plan: 'Plan a trip',
    upcoming: 'Upcoming',
    past: 'Past',
    /** Countdown on a planned trip: "in 3 days" / "tomorrow" / "today". */
    inDays: 'in {n} days',
    tomorrow: 'tomorrow',
    today: 'today',
    nights: '{n} nights',
    dayTrip: 'day trip',
    completed: 'Completed',
  },
  tripDetail: {
    title: 'Trip plan',
    planned: 'Planned',
    route: 'Route',
    dates: 'Dates',
    contact: 'Trusted contact',
    grace: 'Grace period',
    graceValue: 'Alert {n}h after a missed check-in',
    difficulty: 'Difficulty',
    directions: 'Directions to the trailhead',
    directionsHint: 'Opens your maps app. Talan takes over where the road stops.',
    directionsFailed: 'No maps app could open directions',
    directionsNoPoint: 'No trailhead coordinates for this route',
    startNow: 'Start this trip',
    delete: 'Delete plan',
    deleted: 'Plan deleted',
    notFound: 'That trip is no longer here',
    back: 'Back to trips',
  },
  complete: {
    title: 'Welcome back',
    sub: 'Your contact has been told the trip is over.',
    safeReturns: 'safe returns',
    streak: 'in a row',
    onTrail: 'on trail',
    climbed: 'climbed',
    checkIns: 'check-ins',
    /** Never framed as "don't break it" — a streak must not push anyone up a mountain. */
    nextBadge: 'Next badge at {n} safe returns',
    badgeEarned: '{name} unlocked',
    shareHead: 'Anything the next party should know?',
    shareBody: 'Water, hazards, closures — the things people actually plan around.',
    shareCta: 'Write a heads-up',
    done: 'Done',
  },
  active: {
    title: 'Active trip',
    offline: 'Offline',
    deadline: 'Return deadline',
    until: 'until',
    overdue: 'Overdue',
    overdueBody: 'Your contact is being alerted. Check in if you are safe.',
    checkIn: "I'm OK — check in",
    /** Says "still going", because "I'm safe" read as "I'm home" and left the switch
     *  armed after people were already back — a false alarm to their 留守人. */
    checkInSub: 'Still on the trail · resets your deadline',
    checkedIn: 'Checked in · deadline reset',
    endTrip: "I'm back — end trip",
    endTripHint: 'Hold to stop the countdown',
    endedTitle: 'Trip closed',
    ended: 'Trip ended · your contact has been told',
    extend: 'Extend deadline',
    extendedBy: 'Extended by 2 hours',
    position: 'Your position',
    copy: 'Copy coordinates',
    copied: 'Coordinates copied',
    noFix: 'No GPS fix yet',
    noPermission: 'no permission',
    locationOff: 'location is off',
    gpsUnavailable: 'GPS unavailable',
    searching: 'searching…',
    live: 'live',
    elevation: 'elevation',
    accuracy: 'accuracy',
    sos: 'Emergency & SOS',
    sosToast: 'SOS options — coming soon',
    lastCheckIn: 'Last check-in',
    /** Honest until a backend exists — see the footer in ActiveTripDashboard. */
    localOnly: 'kept on this device only',
    empty: 'No active trip',
    emptyBody: 'Plan a trip and Talan will watch the clock while you are out.',
    plan: 'Plan a trip',
  },
  stub: {
    cameraTitle: 'Camera',
    cameraBody: 'Plant & wildlife ID lands in a later pass.',
    comingSoon: 'Coming soon',
  },
  /**
   * Everything that used to be the Profile tab.
   *
   * Moved wholesale the day Profile became a record of what someone has actually
   * walked. A theme picker and a person's climbing total are different kinds of thing,
   * and every comparable app agrees on which one gets the screen: settings go behind a
   * gear, the record goes in front of it.
   */
  /**
   * Writing up a trip for the people who go next.
   *
   * The copy leans on "the next party" throughout rather than on followers or an
   * audience, because that is who this is actually for. A report is a favour, and the
   * screen is skippable from every step.
   */
  /**
   * One report on its own screen — the only place a shared route can be taken.
   */
  postDetail: {
    missing: 'That report is no longer here',
    save: 'Save this route',
    savedLabel: 'Saved',
    saved: 'Route saved',
    saveFailed: 'Could not save that route. Try again in a moment.',
    saveHint: '{n} points · {d}. Saved routes work offline once kept.',
    /**
     * Said plainly rather than implied by a line that starts nowhere in particular.
     * Somebody deciding whether to follow this needs to know the beginning is missing
     * before they are standing at what they think is the start.
     */
    trimmed: 'The first and last {n} m are hidden by the person who shared this.',
  },
  report: {
    title: 'Share the conditions',
    intro:
      'What was it actually like? The next party reads this before they go, so the awkward details are the useful ones.',
    titleLabel: 'Headline',
    titlePlaceholder: 'Qixing main peak before sunrise',
    bodyLabel: 'How it went',
    bodyPlaceholder: 'Optional. Route finding, timings, whether it matched the map.',
    headsUpLabel: 'Anything to warn people about?',
    headsUpHint:
      'Water, hazards, closures, a bridge that is out. This is shown in orange at the top of your report.',
    headsUpPlaceholder: 'Optional',
    placeLabel: 'Where was this?',
    placeHint: 'Filled in from where you started. Change it to whatever people call it.',
    placePlaceholder: 'Yangmingshan',
    /**
     * The route toggle and its trim.
     *
     * The copy names the risk rather than the feature. "Share your route" invites a yes;
     * saying that a track starts where you set off is what lets somebody decide.
     */
    shareRoute: 'Share the route you walked',
    shareRouteHint:
      'Others can save your line and follow it. Your recording starts where you set off, so the ends are hidden by default.',
    trimLabel: 'Hide from each end',
    trimHint:
      'Trimmed on this phone before anything is uploaded — the full track never leaves it.',
    trimOff: 'None',
    routeSummary: '{n} points · {d} shared',
    routeTrimmedAway: 'Nothing left to share at this setting — the walk was shorter than the trim.',
    publish: 'Publish',
    published: 'Report published',
    failed: 'Could not publish that. Try again in a moment.',
    /**
     * The one hard gate in the app, and it is enforced by the database rather than here.
     * Reading conditions never needs an account; attaching your name to a claim does.
     */
    needsAccountTitle: 'Publishing needs an account',
    needsAccountBody:
      'Reading the feed never will — but a report carries your name, and a phone-only account has no name to carry.',
    needsAccountCta: 'Set up an account',
    nameLabel: 'What name should this appear under?',
    nameHint: 'Shown on everything you publish. You can change it in Settings.',
    namePlaceholder: 'Your name or trail name',
    nameSaved: 'Name saved',
    /** Settings → Account. */
    displayName: 'Display name',
    displayNameHint: 'The name on your trip reports.',
    save: 'Save',
  },
  settings: {
    title: 'Settings',
    /** Accessibility label on the gear, whose visible form is an icon. */
    open: 'Settings',
    appearance: 'Appearance',
    /** Follows the phone's own dark-mode setting. */
    themeSystem: 'Auto',
    themeLight: 'Light',
    themeDark: 'Dark',
    themeHint: 'Light reads better in sun. Dark is easier on your eyes at camp.',
    terrain: 'Terrain shading',
    terrainOn: 'On',
    terrainOff: 'Off',
    terrainHint:
      'Shades the shape of the ground and draws contour lines on maps. Turn it off if the shading is hard to look at.',
    basemap: 'Map detail',
    basemapHint:
      'Terrain colours the ground by height, which reads best in the high mountains. Aerial imagery shows what is actually there, which reads better in the hills and near towns. Contour lines stay on either way.',
    pitch3d: '3D terrain',
    pitch3dOn: 'Tilted',
    pitch3dOff: 'Flat',
    pitch3dHint:
      'Tilts full-screen maps so ridges and valleys stand up. Heights are raised on wide views, where true scale would show almost nothing, and settle back to true scale as you zoom in to a trail — so what you judge a slope from is never exaggerated. Uses more battery and data, and a tilted map makes distances harder to judge, so flat is the default.',
    storage: 'Map storage',
    clearCache: 'Clear cached map tiles',
    clearCacheHint:
      'Frees space used by map areas you have only looked at. Downloaded offline maps are kept.',
    cacheCleared: 'Cached map tiles cleared',
    language: 'Language',
  },
  /**
   * Turning the phone-only account into one that can move to another phone.
   *
   * Every string here has to carry one idea: this is an offer, not a requirement.
   * Talan signs everybody in anonymously on first launch and every screen works that
   * way forever — a registration wall between somebody and the screen that tells
   * their family where they are is the wrong trade. So the copy says what is gained,
   * never what is withheld, and there is no word for "required" anywhere in it.
   */
  account: {
    title: 'Account',
    anonTitle: 'This record lives on this phone',
    anonBody:
      'Add an email and your trips, tracks and saved trails follow you to a new phone. Nothing you have already recorded changes, and you can keep using Talan without one.',
    anonCta: 'Add an email',
    /**
     * The Google branch. Linking, not signing in — the distinction is the feature.
     */
    google: 'Continue with Google',
    googleFailed: 'Google sign-in did not finish. Try again, or use an email instead.',
    googleExists: 'That Google account already belongs to another Talan account. Sign in to it with its email instead.',
    emailLabel: 'Email address',
    emailPlaceholder: 'you@example.com',
    sendCode: 'Send me a code',
    codeLabel: 'Verification code',
    codeSent: 'Code sent to {email}',
    codeHint: 'Check your inbox and type the code. Nothing on this phone is waiting on it.',
    verify: 'Confirm',
    verified: 'Email confirmed',
    resend: 'Send another code',
    existsTitle: 'That email already has an account',
    existsBody:
      'Sign in to it instead. What you have recorded on this phone stays on this phone, and gets pushed up to that account.',
    passwordLabel: 'Password',
    signIn: 'Sign in',
    setPasswordTitle: 'Set a password',
    setPasswordBody:
      'Optional. It lets you sign in without waiting for a code. Skip it and a code works every time.',
    savePassword: 'Save password',
    passwordSaved: 'Password saved',
    skip: 'Not now',
    signedInAs: 'Signed in as {email}',
    signOut: 'Sign out',
    signOutHint: 'You can sign back in with this email on any phone.',
    /** Shown instead of Sign out while the account is still phone-only. */
    signOutBlocked:
      'Add an email before signing out. A phone-only account cannot be signed back in to, so signing out would end it.',
    emailFailed: 'That did not work. Check the address and try again.',
    /**
     * The server took the address and then could not send to it.
     *
     * Deliberately does not mention the address. A real tester hit this with a
     * perfectly good email and was told to check it, which is a loop with no exit —
     * the fault was entirely server-side (SMTP), and the copy has to say so.
     */
    mailerFailed:
      'Talan could not send the email just now. Nothing is wrong with your address — try again in a few minutes.',
    rateLimited: 'Too many attempts. Wait a few minutes and try again.',
    codeFailed: 'That code was not accepted. Check it, or ask for a new one.',
    passwordFailed: 'That password was not accepted. Try a longer one.',
    signInFailed: 'That email and password did not match an account.',
    unavailable: 'Accounts are not set up in this build.',
  },
  /**
   * The Profile tab proper: who you are, and what you have walked.
   *
   * Every figure here is measured rather than set — distance, climbing and moving time
   * come from recorded tracks, safe returns from completed trips. Nothing on this screen
   * is a goal or a streak, because missing a target is not a thing this app should ever
   * say to someone about a mountain.
   */
  profile: {
    /** Stands in for a name until someone signs in. */
    guest: 'Guest',
    sinceUnknown: 'Welcome to Talan',
    thisYear: 'This year',
    lifetime: 'All time',
    records: 'Personal bests',
    safety: 'Safety record',
    recent: 'Recent activity',
    seeAll: 'See all',
    saved: 'Saved trails',
    statDistance: 'Distance',
    statTime: 'Moving time',
    statAscent: 'Ascent',
    statTracks: 'Tracks',
    recordLongest: 'Longest walk',
    recordClimb: 'Biggest climb',
    recordDuration: 'Longest time out',
    safeReturns: 'Safe returns',
    safeReturnsBody: 'Trips you started and closed out.',
    nextBadge: '{n} more to {badge}',
    badgeMax: 'Every badge earned.',
    emptyTitle: 'Nothing recorded yet',
    emptyBody: 'Record a walk and your distance, climbing and time start adding up here.',
    emptySaved: 'Trails you bookmark will be kept here.',
    monthlySpark: 'Distance by month',
    /**
     * Durations on the stat cards. Split from `formatDuration`'s h:mm:ss, which is a
     * clock and reads as one — a lifetime total rendered that way is `250:03:11`.
     *
     * The unit letters are here rather than in the formatter for two reasons: they were
     * English in every locale, and `m` for minutes was landing beside `m` for metres in
     * the same row. 分 and 公尺 are not confusable; `m` and `m` are.
     */
    spanHm: '{h}h {m}m',
    spanM: '{m}m',
    /** Spoken form of the section actions, which all read "See all" on their own. */
    seeAllOf: 'See all {section}',
  },
  /** Controls that sit on a map, shared by every screen that shows one. */
  map: {
    locate: 'Center on my location',
    faceHeading: 'Turn the map to face the way I am pointing',
    stopHeading: 'Keep the map facing north',
    showSatellite: 'Show aerial imagery',
    showTerrain: 'Show terrain',
    satelliteOn: 'Aerial imagery',
    terrainOn: 'Terrain',
    /** No fix yet — said plainly rather than moving the map somewhere invented. */
    noFix: 'No GPS fix yet — nothing to center on',
  },
  choosing: {
    searchPlaceholder: 'Search trails, rivers, or trips',
    weather: '☀️ 24°',
    summary: '142 trails nearby',
    /** Real count from the Forestry Agency feed, narrowed by the search box. */
    summaryCount: '{n} trails',
    filterChips: [
      'Difficulty', 'Length', 'Elevation gain', 'Highest point', 'Distance away',
      'Kid friendly', 'Dog friendly', 'Accessibility', 'Activity', 'Features',
      'Route type', 'Visitation', 'Rating',
    ],
    weatherToast: 'Weather details — coming soon',
    importRoute: 'Import a route',
    recent: 'Recent',
    saved: 'Saved',
    /** Spoken labels for the bookmark. It is an icon with no text beside it, so
     *  the trail's name has to be carried in the label or the control announces
     *  itself as "button" in a list of twenty identical buttons. */
    closeSearch: 'Close search',
    /** Result sections while typing — trails first (they can be planned), then places. */
    searchTrails: 'Trails',
    searchPlaces: 'Places',
    searchNoMatch: 'No trails or places match “{q}”',
    saveTrail: 'Save {name}',
    unsaveTrail: 'Remove {name} from saved',
    emptySaved: 'Trails you save will show up here.',
    /** Trip type — 登山 / 縱走 / 溯溪 in Chinese. */
    kind: { hike: 'Hike', traverse: 'Traverse', river: 'River tracing' },
    /** Access permits, by their official English names (入園證 / 入山證). */
    permitPark: 'Park entry permit',
    permitMountain: 'Mountain entry permit',
    packReady: 'Pack',
    /** Difficulty chip labels, keyed by the `Difficulty` value a trail carries. */
    diff: { Easy: 'Easy', Moderate: 'Moderate', Hard: 'Hard' },
    diffEstimated: 'estimated',
    diffEstimatedNote:
      'Difficulty is estimated from the trail’s length and high point. It is not a surveyed grade — check conditions and a recent trip report before you go.',
    densityPhoto: 'Photo',
    densityList: 'List',
    densityLabel: 'Result density',
  },
  trip: {
    steps: ['Route', 'Contact', 'Download', 'Confirm'],
    start: 'Start',
    end: 'End',
    routePreviewTitle: 'Route preview',
    /** Shown when the basemap cannot load. The route itself is still drawn. */
    mapUnavailable:
      'This is your route. The background map is not downloaded for this area, so it cannot be shown without a connection.',
    mapRetry: 'Try loading the map again',
    elevation: 'Elevation',
    trailFacts: 'Trail',
    gain: 'Gain',
    high: 'High',
    low: 'Low',
    length: 'Length',
    walk: 'Walk',
    noFacts: 'No route figures published for this trail.',
    weather: 'Weather',
    sample: 'Sample',
    sunny: 'Sunny',
    details: 'Trip Details',
    tripName: 'Trip Name',
    tripNamePlaceholder: 'Name your trip',
    starts: 'Starts',
    returnBy: 'Return by',
    selectDate: 'Select a date',
    warnPrefix: 'Please add ',
    warnSuffix: ' before continuing.',
    missingName: 'a trip name',
    missingStart: 'a start date',
    missingReturn: 'a return date',
    /** A whole sentence, unlike the missing* fragments — it does not go through joinList. */
    warnReturnBeforeStart: 'Your return date is before your start date. Pick a later return before continuing.',
    timeLabel: 'What time?',
    hour: 'Hour',
    minute: 'Min',
    backToCalendar: 'Back to the calendar',
  },
  contact: {
    alertHead: 'Who should we alert?',
    trustedContact: 'Trusted contact',
    lineTitle: 'LINE Notify',
    lineBadge: 'RECOMMENDED',
    lineSub: 'The way most people in Taiwan stay reachable',
    emailTitle: 'Email / SMS backup',
    emailSub: "An alternative if LINE isn't available",
    ackTitle: 'Send weather acknowledgements',
    ackSub: 'Your contact sees when you accept a warning',
    groupHead: 'Hiking as a group?',
    groupBody:
      "If your hiking partners also use Talan, their check-ins count toward yours — so the alarm never rests on a single phone. If one person goes dark, the group's still-live phones keep your contacts informed.",
    addPartner: 'Add a partner',
    addAnother: 'Add another partner',
    inYourGroup: 'In your group',
    graceHead: 'Grace period',
    graceSub: 'Wait this long after your deadline before alerting.',
    graceNote:
      "Pre-set from this route's profile — high-alpine terrain means dropped signal is expected, so the window runs longer. If silence continues past it, Talan recommends escalating to a rescue call.",
    partnerTitle: 'Add a partner',
    yourPartners: 'Your partners',
    inviteOr: 'or invite someone new',
    shareLine: 'Share LINE invite',
    showQR: 'Show QR code',
    privacy:
      'Partners decide whether to accept, and only see each other while a trip is actively shared — never before or after.',
    qrCaption: "Scan to join this trip's safety group on Talan",
    lineToast: 'LINE invite link copied — placeholder',
  },
  download: {
    sectionHead: 'Download for offline · before you lose signal',
    areaLabel: 'Map area',
    /** Exact — tile coverage of a box is arithmetic, not estimation. */
    tiles: 'tiles',
    /** Approximate, and labelled so. Real tile size varies ~3x with terrain. */
    estimate: 'about {n}',
    onDevice: 'On device',
    zoomRange: 'Detail',
    downloadCta: 'Download this area',
    downloading: 'Downloading…',
    ready: 'Offline ready',
    failed: 'Download failed',
    retry: 'Try again',
    remove: 'Delete offline map',
    removed: 'Offline map deleted',
    readyToast: 'Offline map ready — this area works with no signal',
    /** The honest division of labour: geometry is local, the basemap is not. */
    explainer:
      'Your route is stored on this phone either way. The background map is not — download it here, or the map is blank when the signal goes.',
    /** Most of a first download is map fonts, which every later area reuses. */
    firstDownloadNote:
      'Most of this first download is map fonts and styling — about {n}. Every area you download after this one reuses them, so the next is only the map tiles.',
    tilesOnlyNote: 'Fonts and styling are already on this phone, so this is map tiles only.',
    tooBig:
      'This area is too large to download in one go. Pick a smaller area, or download it in sections.',
    noRoute: 'This trail has no downloadable map area yet.',
    skip: 'You can continue without downloading, but do it before you lose signal.',
  },
  confirm: {
    title: 'Confirm & share.',
    sub: 'Step 4 of 4',
    reviewHead: 'Review your plan',
    destination: 'Destination',
    duration: 'Duration',
    alerts: 'Alerts',
    group: 'Group',
    gracePeriod: 'Grace period',
    backBy: 'back by',
    checkInsOnly: 'check-ins only',
    lineNotify: 'LINE Notify',
    emailSms: 'Email / SMS',
    solo: 'Solo',
    trackHead: 'Live tracking link · for your contact',
    trackUrl: 'track.talan.app/m/8fq2k',
    statusOnly: 'Status only',
    expires: 'Expires when the trip ends',
    ownNote:
      "Your data stays yours — export the whole trip as GPX anytime. It's never sold, and it's shared only through the tracking link you choose to create.",
    startTrip: 'Start trip',
    copied: 'Link copied',
    shareFallback: 'Share sheet — placeholder',
  },
  learn: {
    title: 'Learn',
    sub: 'Trail-ready skills for your trip',
    sectionHead: 'Before you head out',
    note: 'Placeholder — the full lessons land in a future update.',
    lessonToast: 'Lesson coming soon',
  },

  record: {
    /**
     * Android foreground-service notification. It stays in the shade for the whole
     * recording, so it states what is happening and claims nothing else.
     */
    notificationTitle: 'Recording your track',
    notificationBody: 'Talan is following your route. Tap to open.',

    /**
     * Shown before the system "Always allow" dialog, never instead of it. A
     * reflexive no here costs a sheet dismissal; a reflexive no to the system dialog
     * costs the permission, and on iOS that is only reversible in Settings.
     */
    whyTitle: 'Keep recording with the screen off',
    whyBody:
      'To follow your route while your phone is in your pocket, Talan needs location access all the time. Your track stays on this device.',
    whyContinue: 'Continue',
    whyNotNow: 'Not now',

    /** Background was declined. We still record, and we say plainly what breaks. */
    screenOnTitle: 'Screen-on recording only',
    screenOnBody:
      'Without background access, locking your phone stops the recording and the rest of the track is lost.',

    /** Entry points. "Free roam" is the case with no planned route to follow. */
    entryTitle: 'Record a track',
    entryBody: 'Walk anywhere and Talan draws where you went. No route needed.',

    title: 'Recording',
    start: 'Start recording',
    pause: 'Pause',
    resume: 'Resume',
    finish: "I'm done",
    finishHint: 'Hold to stop and save',
    discard: 'Discard this track',

    /**
     * Stat labels. Distance leads; pace is deliberately absent — see RecordStats.
     *
     * Named as nouns rather than abbreviations. "Elapsed" and "Moving" only meant anything
     * beside each other, and "Ascent" sat next to "Altitude" reading as its synonym. The
     * Chinese had always been right; it was the English that needed the nouns back.
     */
    distance: 'Distance',
    elapsed: 'Total time',
    moving: 'Moving time',
    ascent: 'Total climb',
    /**
     * The two labels that take Total climb's place, for a run and for a ride.
     *
     * The unit lives in the value here, not the label, because every other cell in the
     * grid does that and a lone bare number beside `2.00 km` reads as a different kind
     * of figure. Both are against MOVING time, which is the convention every running app
     * uses and the reason the moving-time fix had to land before these could exist.
     */
    pace: 'Pace',
    speed: 'Speed',

    /**
     * What the walker says the track is, before they start it.
     *
     * Picked, never detected — see `lib/tracking/activity.ts` for why. Four types and no
     * "other": a fifth chip that means nothing would be the one people tap to avoid
     * choosing, and the value would then have to be handled everywhere as a third kind
     * of null.
     */
    activityHike: 'Hike',
    activityWalk: 'Walk',
    activityRun: 'Run',
    activityRide: 'Ride',
    altitude: 'Altitude now',
    /**
     * Sunset where the walker is, computed offline. It replaced a "Points" cell that showed
     * how many GPS fixes had been written — an internal sampling count nobody can act on.
     */
    sunset: 'Sunset',

    /** The number a rescue dispatcher asks for, which the app has always known and never shown. */
    position: 'Position',
    copyPosition: 'Copy',
    positionCopied: 'Position copied',
    fixAge: 'Last fix {t} ago',

    /** The bar above the tab bar while a recording runs elsewhere in the app. */
    barRecording: 'Recording',
    /** Row still open, but the OS is no longer running the task behind it. */
    barStopped: 'Recording stopped',
    barPaused: 'Paused',
    barReturn: 'Tap to return',

    /** Shown while there is no fix yet. Never a fake position. */
    acquiring: 'Finding you…',
    noPermission: 'Location permission is needed to record a track',
    openSettings: 'Open settings',

    /** Recovery, from a session that outlived the app. */
    recoverTitle: 'A recording was not finished',
    recoverBody: '{when} · {distance} logged',
    recoverResume: 'Resume',
    recoverSave: "Save what's here",
    recoverDiscard: 'Discard',

    /** Walking a line somebody else recorded. Chosen before starting, then fixed. */
    followRoute: 'Follow a saved route',
    followingRoute: 'Following {name}',
    savedToast: 'Track saved',
    discardedToast: 'Track discarded',
    /** The way out of the summary. Without it, finishing led nowhere. */
    viewTrack: 'View this track',
  },
  /** The saved-track surface: the Tracks segment and one track's summary. */
  track: {
    tab: 'Tracks',
    listEmptyTitle: 'No tracks yet',
    listEmptyBody: 'Record one and it will be kept here, on this device.',
    unnamed: 'Untitled track',
    namePlaceholder: 'Name this track',
    nameHint: 'Where you went, or what it was for. Leave it blank to keep the date.',
    nameSaved: 'Name saved',
    elevation: 'Elevation',
    /** Publishing to Talan's own feed, as opposed to the OS share sheet below it. */
    publish: 'Share to the feed',
    share: 'Share this track',
    expand: 'Open the map full screen',
    detailTitle: 'Recorded track',
    delete: 'Delete this track',
    deleted: 'Track deleted',
    /**
     * Shown on a track whose points were partly unusable.
     *
     * It no longer promises those stretches are uncounted, because they are: a drive with
     * the sky blocked is a real journey, and it is measured over a longer baseline rather
     * than discarded. The dashes still mean "do not trust this line to the metre", which
     * is the honest thing for the map to say and a different claim entirely.
     */
    degradedNote:
      '{n}% of this track was recorded with a weak GPS fix. Those parts are drawn dashed — the distance is still counted, but the line through them is approximate.',
  },

  /**
   * The card people post to Instagram. It is the app's only outward-facing surface, so the
   * copy is about what leaves the phone rather than about the controls.
   */
  shareCard: {
    heading: 'Share',
    /**
     * Two exports, not two designs. The sticker is the same drawing with nothing behind
     * it, for somebody who would rather place it on their own photo than accept ours.
     */
    format: 'Format',
    formatCard: 'Card',
    formatSticker: 'Sticker',
    /**
     * Says where the paste actually lives. Instagram's Story editor has no long-press
     * paste on Android — the image arrives through the keyboard's clipboard strip, which
     * is exactly what Strava tells its own users. Promising a plain paste would be a
     * promise the platform breaks.
     */
    stickerHint:
      'Transparent PNG. Save it, or copy it and paste from your keyboard\u2019s clipboard.',
    copy: 'Copy sticker',
    copied: 'Sticker copied',
    copyFailed: 'Could not copy the sticker.',
    background: 'Background',
    photo: 'Your photo',
    elevation: 'Elevation',
    choosePhoto: 'Choose a photo',
    /** Two colours, not a picker: white carries dark photos, green carries bright ones. */
    lineColor: 'Route line',
    lineWhite: 'White',
    lineGreen: 'Green',
    noPhotoAccess: 'Talan needs permission to read your photos.',
    share: 'Share',
    save: 'Save image',
    saved: 'Saved to your photos',
    saveFailed: 'Could not save the image.',
    shareFailed: 'Could not open the share sheet.',
    rendering: 'Making your card…',
    renderFailed: 'Could not make the card.',
    noRoute: 'This track has no route to draw.',
    /**
     * Said before the share, not after. The trim on a published report can be changed later;
     * an image in somebody else's feed cannot be, so this is the last honest moment to say so.
     */
    permanent: 'An image cannot be un-shared. Check the route before you send it.',
  },
  /** The safe-return ladder in lib/badges.ts, keyed by badge id (初登 / 常客 / 山友 / 縱走者). */
  badges: {
    firstClimb: 'First Climb',
    regular: 'Regular',
    mountainFriend: 'Mountain Friend',
    traverser: 'Traverser',
  },
};

export type Strings = typeof en;

export const zh: Strings = {
  common: {
    continue: '繼續',
    cancel: '取消',
    done: '完成',
    close: '關閉',
    or: '或',
    back: '返回',
  },
  nav: {
    home: '首頁',
    trips: '行程',
    camera: '相機',
    learn: '學習',
    profile: '個人',
  },
  home: {
    brandWord: 'Talan',
    brandMark: '踏嵐',
    searchPlaceholder: '搜尋步道、溪流或行程',
    tabs: ['最新', '我的'],
    plan: '規劃',
    notifications: '通知',
    feedEmptyTitle: '還沒有回報',
    feedEmptyBody: '當有人完成行程並寫下路況，就會顯示在這裡。',
    feedMineEmptyTitle: '你還沒有寫過',
    feedMineEmptyBody: '完成一趟行程後，踏嵐會邀請你分享當天的路況。',
    feedErrorTitle: '無法載入動態',
    feedErrorBody: '這是唯一需要連線的畫面。你的行程、軌跡與地圖都仍可使用。',
    retry: '重新載入',
  },
  post: {
    safe: '平安下山',
    onTrail: '行程時間',
    climbed: '總爬升',
    checkIns: '回報次數',
    headsUp: '注意：',
    useful: '人覺得有用',
    someone: '踏嵐山友',
    route: '路線',
    distance: '距離',
    justNow: '剛剛',
    minutesAgo: '{n} 分鐘前',
    hoursAgo: '{n} 小時前',
    daysAgo: '{n} 天前',
    markUseful: '標記這則回報為有用',
    unmarkUseful: '取消有用標記',
  },
  trips: {
    title: '行程',
    sub: '你規劃的行程與去過的地方',
    emptyTitle: '尚無行程',
    emptyBody: '規劃一趟行程，踏嵐會在你上山時幫你看著時間。',
    emptyPastTitle: '還沒有紀錄',
    emptyPastBody: '完成的行程會保存在這裡。',
    plan: '規劃行程',
    upcoming: '即將出發',
    past: '過往行程',
    inDays: '{n} 天後',
    tomorrow: '明天',
    today: '今天',
    nights: '{n} 夜',
    dayTrip: '單日行程',
    completed: '已完成',
  },
  tripDetail: {
    title: '行程規劃',
    planned: '已規劃',
    route: '路線',
    dates: '日期',
    contact: '留守人',
    grace: '寬限時間',
    graceValue: '未回報 {n} 小時後通知',
    difficulty: '難度',
    directions: '前往登山口的路線',
    directionsHint: '會開啟你的地圖 App。道路結束的地方，才是 Talan 接手的起點。',
    directionsFailed: '沒有可以開啟路線的地圖 App',
    directionsNoPoint: '這條路線沒有登山口座標',
    startNow: '開始這趟行程',
    delete: '刪除規劃',
    deleted: '已刪除規劃',
    notFound: '找不到這趟行程',
    back: '回到行程列表',
  },
  complete: {
    title: '你平安下山了',
    sub: '已通知留守人行程結束。',
    safeReturns: '次平安下山',
    streak: '連續',
    onTrail: '行程時間',
    climbed: '總爬升',
    checkIns: '回報次數',
    nextBadge: '再 {n} 次平安下山可獲得下一個徽章',
    badgeEarned: '已解鎖 {name}',
    shareHead: '有什麼要提醒下一隊的嗎？',
    shareBody: '水源、危險路段、封閉資訊 — 大家真正需要的情報。',
    shareCta: '寫下提醒',
    done: '完成',
  },
  active: {
    title: '進行中的行程',
    offline: '離線',
    deadline: '預計返回時間',
    until: '截止',
    overdue: '已逾時',
    overdueBody: '已通知你的留守人。若你平安，請立即回報。',
    checkIn: '我沒事 — 回報',
    checkInSub: '仍在山上 · 重新計時',
    checkedIn: '已回報 · 已重新計時',
    endTrip: '我下山了 — 結束行程',
    endTripHint: '長按以停止倒數',
    endedTitle: '行程已結束',
    ended: '行程已結束 · 已通知留守人',
    extend: '延長時間',
    extendedBy: '已延長 2 小時',
    position: '你的位置',
    copy: '複製座標',
    copied: '已複製座標',
    noFix: '尚未取得 GPS 定位',
    noPermission: '未授權',
    locationOff: '定位服務已關閉',
    gpsUnavailable: '無法取得 GPS',
    searching: '定位中…',
    live: '即時',
    elevation: '海拔',
    accuracy: '定位精度',
    sos: '緊急求救',
    sosToast: '求救功能 — 即將推出',
    lastCheckIn: '上次回報',
    localOnly: '僅儲存於本機',
    empty: '目前沒有行程',
    emptyBody: '規劃行程後，踏嵐會在你上山時幫你看著時間。',
    plan: '規劃行程',
  },
  stub: {
    cameraTitle: '相機',
    cameraBody: '植物與野生動物辨識將於後續版本推出。',
    comingSoon: '即將推出',
  },
  postDetail: {
    missing: '這則回報已經不在了',
    save: '收藏這條路線',
    savedLabel: '已收藏',
    saved: '路線已收藏',
    saveFailed: '無法收藏這條路線，請稍後再試。',
    saveHint: '{n} 個點 · {d}。收藏後即使離線也能使用。',
    trimmed: '分享者隱藏了起點與終點各 {n} 公尺。',
  },
  report: {
    title: '分享路況',
    intro: '當天實際狀況如何？下一組隊伍出發前會先看這裡，所以越具體越有幫助。',
    titleLabel: '標題',
    titlePlaceholder: '七星山主峰，日出前',
    bodyLabel: '過程如何',
    bodyPlaceholder: '選填。路徑辨識、時間掌握、與地圖是否相符。',
    headsUpLabel: '有什麼要提醒大家的嗎？',
    headsUpHint: '水源、危險地形、封閉路段、斷橋等。這會以橘色顯示在回報最上方。',
    headsUpPlaceholder: '選填',
    placeLabel: '這是在哪裡？',
    placeHint: '依你出發的位置自動填入。可以改成大家慣用的名稱。',
    placePlaceholder: '陽明山',
    shareRoute: '分享你走過的路線',
    shareRouteHint: '其他人可以收藏並依循你的路線。記錄從你出發的地方開始，所以兩端預設會隱藏。',
    trimLabel: '兩端各隱藏',
    trimHint: '在這支手機上先裁切再上傳，完整軌跡不會離開手機。',
    trimOff: '不隱藏',
    routeSummary: '{n} 個點 · 分享 {d}',
    routeTrimmedAway: '以目前設定沒有可分享的路線 — 這段路程比裁切距離還短。',
    publish: '發布',
    published: '回報已發布',
    failed: '發布失敗，請稍後再試。',
    needsAccountTitle: '發布需要帳號',
    needsAccountBody: '閱讀動態永遠不需要帳號，但回報會標上你的名字，而只存在手機上的帳號沒有名字可以標。',
    needsAccountCta: '設定帳號',
    nameLabel: '要用什麼名字發布？',
    nameHint: '會顯示在你發布的所有內容上。可以在設定中修改。',
    namePlaceholder: '你的名字或山名',
    nameSaved: '名稱已儲存',
    displayName: '顯示名稱',
    displayNameHint: '出現在你的路況回報上的名字。',
    save: '儲存',
  },
  settings: {
    title: '設定',
    open: '設定',
    appearance: '外觀',
    themeSystem: '自動',
    themeLight: '日間',
    themeDark: '夜間',
    themeHint: '日間模式在陽光下較清楚，夜間模式在營地較不刺眼。',
    terrain: '地形陰影',
    terrainOn: '開啟',
    terrainOff: '關閉',
    terrainHint: '在地圖上顯示地形起伏與等高線。如果看起來不舒服，可以關閉。',
    basemap: '地圖細節',
    basemapHint:
      '地形以高度為地面上色，在高山地區最清楚；航照影像顯示地面實際的樣子，在丘陵與市鎮附近較好判讀。兩者都會保留等高線。',
    pitch3d: '3D 地形',
    pitch3dOn: '傾斜',
    pitch3dOff: '平面',
    pitch3dHint:
      '讓全螢幕地圖傾斜，稜線與山谷會立體呈現。大範圍檢視時高度會適度放大，否則幾乎看不出起伏；放大到步道時會回到實際比例，所以你用來判斷坡度的畫面不會被誇大。比較耗電也比較耗流量，而且傾斜後較難判斷距離，因此預設為平面。',
    storage: '地圖儲存空間',
    clearCache: '清除地圖暫存',
    clearCacheHint: '釋放僅瀏覽過的地圖範圍所佔用的空間。已下載的離線地圖會保留。',
    cacheCleared: '已清除地圖暫存',
    language: '語言',
  },
  account: {
    title: '帳號',
    anonTitle: '這些紀錄只存在這台手機',
    anonBody:
      '加上電子郵件，你的行程、軌跡與收藏路線就能跟著你換到新手機。已經記錄的內容不會有任何改變，不加也能繼續使用踏嵐。',
    anonCta: '加入電子郵件',
    google: '使用 Google 繼續',
    googleFailed: 'Google 登入未完成。請再試一次，或改用電子郵件。',
    googleExists: '這個 Google 帳號已經屬於另一個踏嵐帳號。請改用那個帳號的電子郵件登入。',
    emailLabel: '電子郵件',
    emailPlaceholder: 'you@example.com',
    sendCode: '寄驗證碼給我',
    codeLabel: '驗證碼',
    codeSent: '驗證碼已寄到 {email}',
    codeHint: '請查看信箱並輸入驗證碼。這台手機上的資料不會等它。',
    verify: '確認',
    verified: '電子郵件已確認',
    resend: '重寄驗證碼',
    existsTitle: '這個電子郵件已經有帳號',
    existsBody: '改用登入即可。這台手機上記錄的內容會留著，並上傳到那個帳號。',
    passwordLabel: '密碼',
    signIn: '登入',
    setPasswordTitle: '設定密碼',
    setPasswordBody: '選填。設定後就不用每次等驗證碼；不設定也可以一直用驗證碼登入。',
    savePassword: '儲存密碼',
    passwordSaved: '密碼已儲存',
    skip: '暫時不用',
    signedInAs: '已登入：{email}',
    signOut: '登出',
    signOutHint: '你可以用這個電子郵件在任何手機重新登入。',
    signOutBlocked: '請先加入電子郵件再登出。只存在手機上的帳號無法重新登入，登出就會消失。',
    emailFailed: '沒有成功。請確認電子郵件後再試一次。',
    mailerFailed:
      '現在無法寄出郵件。你的電子郵件沒有問題，請幾分鐘後再試。',
    rateLimited: '嘗試次數過多。請幾分鐘後再試。',
    codeFailed: '驗證碼不正確。請確認，或重新索取一組。',
    passwordFailed: '這組密碼不被接受，請改用長一點的。',
    signInFailed: '電子郵件與密碼不符合任何帳號。',
    unavailable: '這個版本尚未設定帳號功能。',
  },
  profile: {
    guest: '訪客',
    sinceUnknown: '歡迎使用踏嵐',
    thisYear: '今年',
    lifetime: '累計',
    records: '個人紀錄',
    safety: '安全紀錄',
    recent: '最近活動',
    seeAll: '查看全部',
    saved: '收藏路線',
    statDistance: '距離',
    statTime: '移動時間',
    statAscent: '爬升',
    statTracks: '軌跡',
    recordLongest: '最長距離',
    recordClimb: '最大爬升',
    recordDuration: '最長時間',
    safeReturns: '平安返回',
    safeReturnsBody: '你開始並順利結束的行程。',
    nextBadge: '再 {n} 次可得「{badge}」',
    badgeMax: '所有徽章都已取得。',
    emptyTitle: '還沒有紀錄',
    emptyBody: '記錄一段路程，距離、爬升與時間就會從這裡開始累積。',
    emptySaved: '你收藏的路線會保存在這裡。',
    monthlySpark: '每月距離',
    spanHm: '{h} 小時 {m} 分',
    spanM: '{m} 分',
    seeAllOf: '查看全部{section}',
  },
  map: {
    locate: '定位到我的位置',
    faceHeading: '將地圖轉向我面對的方向',
    stopHeading: '讓地圖保持朝北',
    showSatellite: '顯示航照影像',
    showTerrain: '顯示地形',
    satelliteOn: '航照影像',
    terrainOn: '地形',
    noFix: '尚未取得 GPS 定位，無法定位',
  },
  choosing: {
    searchPlaceholder: '搜尋步道、溪流或行程',
    weather: '☀️ 24°',
    summary: '附近有 142 條步道',
    summaryCount: '{n} 條步道',
    filterChips: [
      '難度', '長度', '爬升高度', '最高點', '距離',
      '適合兒童', '可帶寵物', '無障礙', '活動類型', '特色',
      '路線類型', '造訪人次', '評分',
    ],
    weatherToast: '天氣詳情 — 即將推出',
    importRoute: '匯入路線',
    recent: '最近瀏覽',
    saved: '已收藏',
    closeSearch: '關閉搜尋',
    searchTrails: '步道',
    searchPlaces: '地點',
    searchNoMatch: '找不到符合「{q}」的步道或地點',
    saveTrail: '收藏{name}',
    unsaveTrail: '將{name}從收藏中移除',
    emptySaved: '你收藏的步道會顯示在這裡。',
    kind: { hike: '登山', traverse: '縱走', river: '溯溪' },
    permitPark: '入園證',
    permitMountain: '入山證',
    packReady: '離線包',
    diff: { Easy: '簡單', Moderate: '中等', Hard: '困難' },
    diffEstimated: '估算',
    diffEstimatedNote: '難度由步道長度與最高點推估，並非實地分級。出發前請確認天候與最近的行程紀錄。',
    densityPhoto: '圖片',
    densityList: '列表',
    densityLabel: '顯示密度',
  },
  trip: {
    steps: ['路線', '聯絡人', '離線下載', '確認'],
    start: '起點',
    end: '終點',
    routePreviewTitle: '路線預覽',
    mapUnavailable: '這是你的路線。此範圍的背景地圖尚未下載，沒有網路時無法顯示。',
    mapRetry: '重新載入地圖',
    elevation: '海拔',
    trailFacts: '步道資料',
    gain: '總爬升',
    high: '最高',
    low: '最低',
    length: '長度',
    walk: '步行時間',
    noFacts: '此步道未公布路線數據。',
    weather: '天氣',
    sample: '範例',
    sunny: '晴天',
    details: '行程資訊',
    tripName: '行程名稱',
    tripNamePlaceholder: '為你的行程命名',
    starts: '出發日',
    returnBy: '預計返回',
    selectDate: '選擇日期',
    warnPrefix: '請先填寫',
    warnSuffix: '，才能繼續。',
    missingName: '行程名稱',
    missingStart: '出發日期',
    missingReturn: '返回日期',
    warnReturnBeforeStart: '返回日期早於出發日期，請改選較晚的日期再繼續。',
    timeLabel: '幾點？',
    hour: '時',
    minute: '分',
    backToCalendar: '回到日曆',
  },
  contact: {
    alertHead: '該通知誰？',
    trustedContact: '信任聯絡人（留守人）',
    lineTitle: 'LINE 通知',
    lineBadge: '建議',
    lineSub: '台灣多數人最常用的聯絡方式',
    emailTitle: '電子郵件／簡訊備援',
    emailSub: '當 LINE 無法使用時的替代方案',
    ackTitle: '傳送天氣警示確認',
    ackSub: '你的聯絡人會看到你已確認警示',
    groupHead: '結伴同行嗎？',
    groupBody:
      '如果你的山友也使用踏嵐，他們的回報同樣算數 — 警報就不會只依賴單一支手機。若有人失聯，隊伍中仍在線的手機會持續讓你的聯絡人掌握狀況。',
    addPartner: '新增夥伴',
    addAnother: '再新增夥伴',
    inYourGroup: '已在隊伍中',
    graceHead: '寬限時間',
    graceSub: '超過預計返回時間後，等待這段時間再發出警報。',
    graceNote:
      '已依這條路線的特性預設 — 高山地形本來就容易收不到訊號，因此寬限時間較長。若超過後仍無消息，踏嵐建議升級為報案求援。',
    partnerTitle: '新增夥伴',
    yourPartners: '你的夥伴',
    inviteOr: '或邀請新朋友',
    shareLine: '分享 LINE 邀請',
    showQR: '顯示 QR Code',
    privacy:
      '夥伴可自行決定是否接受，且僅在行程分享期間才看得到彼此 — 行程前後都不會。',
    qrCaption: '掃描以加入這趟行程的踏嵐安全群組',
    lineToast: 'LINE 邀請連結已複製 — 示意功能',
  },
  download: {
    sectionHead: '離線下載 · 趁還有訊號時先準備',
    areaLabel: '地圖範圍',
    tiles: '圖磚',
    estimate: '約 {n}',
    onDevice: '已存於裝置',
    zoomRange: '詳細度',
    downloadCta: '下載此範圍',
    downloading: '下載中…',
    ready: '離線就緒',
    failed: '下載失敗',
    retry: '重試',
    remove: '刪除離線地圖',
    removed: '已刪除離線地圖',
    readyToast: '離線地圖已就緒 — 此範圍無訊號也能用',
    explainer: '你的路線本來就存在手機裡；背景地圖不是。請在這裡先下載，否則沒訊號時地圖會是空白的。',
    firstDownloadNote:
      '第一次下載的容量大多是地圖字型與樣式（約 {n}）。之後下載其他範圍都會重複使用，只需要下載圖磚。',
    tilesOnlyNote: '字型與樣式已存在手機中，這次只需下載圖磚。',
    tooBig: '此範圍太大，無法一次下載。請縮小範圍，或分段下載。',
    noRoute: '此步道尚無可下載的地圖範圍。',
    skip: '你可以先跳過，但請務必在失去訊號前完成下載。',
  },
  confirm: {
    title: '確認並分享。',
    sub: '第 4 步，共 4 步',
    reviewHead: '檢視你的計畫',
    destination: '目的地',
    duration: '行程長度',
    alerts: '警示通知',
    group: '隊伍',
    gracePeriod: '寬限時間',
    backBy: '預計返回',
    checkInsOnly: '僅回報打卡',
    lineNotify: 'LINE 通知',
    emailSms: '電子郵件／簡訊',
    solo: '單獨行動',
    trackHead: '即時追蹤連結 · 提供給你的聯絡人',
    trackUrl: 'track.talan.app/m/8fq2k',
    statusOnly: '僅顯示狀態',
    expires: '行程結束後失效',
    ownNote:
      '你的資料屬於你 — 隨時可將整趟行程匯出為 GPX。我們絕不販售，且僅透過你自行建立的追蹤連結分享。',
    startTrip: '開始行程',
    copied: '連結已複製',
    shareFallback: '分享面板 — 示意功能',
  },
  learn: {
    title: '學習',
    sub: '為你的行程準備的山野技能',
    sectionHead: '出發前必看',
    note: '這是預留位置 — 完整課程將於後續版本推出。',
    lessonToast: '課程即將推出',
  },

  record: {
    notificationTitle: '正在記錄軌跡',
    notificationBody: 'Talan 正在記錄你的路線，點擊開啟。',

    whyTitle: '螢幕關閉時繼續記錄',
    whyBody:
      '手機放在口袋時要持續記錄路線，Talan 需要「一律允許」的位置權限。你的軌跡只會留在這台裝置上。',
    whyContinue: '繼續',
    whyNotNow: '暫時不要',

    screenOnTitle: '僅在螢幕開啟時記錄',
    screenOnBody: '沒有背景位置權限，鎖定螢幕就會停止記錄，之後的軌跡都會遺失。',

    entryTitle: '記錄軌跡',
    entryBody: '不需要預先規劃路線，走到哪裡 Talan 就畫到哪裡。',

    title: '記錄中',
    start: '開始記錄',
    pause: '暫停',
    resume: '繼續',
    // Was 我走完了 — "I have finished WALKING", which stopped being true the moment the
    // activity picker offered a ride. 我完成了 says exactly what the English does.
    finish: '我完成了',
    finishHint: '長按結束並儲存',
    discard: '捨棄這條軌跡',

    distance: '距離',
    elapsed: '總時間',
    moving: '移動時間',
    ascent: '總爬升',
    pace: '配速',
    speed: '均速',

    activityHike: '登山',
    activityWalk: '散步',
    activityRun: '跑步',
    activityRide: '騎車',
    altitude: '目前海拔',
    sunset: '日落',

    position: '座標',
    copyPosition: '複製',
    positionCopied: '座標已複製',
    fixAge: '{t} 前定位',

    barRecording: '記錄中',
    barStopped: '記錄已中斷',
    barPaused: '已暫停',
    barReturn: '點擊返回',

    acquiring: '正在定位…',
    noPermission: '記錄軌跡需要位置權限',
    openSettings: '開啟設定',

    recoverTitle: '有一段記錄沒有結束',
    recoverBody: '{when} · 已記錄 {distance}',
    recoverResume: '繼續記錄',
    recoverSave: '儲存目前進度',
    recoverDiscard: '捨棄',

    followRoute: '依循收藏的路線',
    followingRoute: '正在依循 {name}',
    savedToast: '軌跡已儲存',
    discardedToast: '軌跡已捨棄',
    viewTrack: '查看這條軌跡',
  },
  track: {
    tab: '軌跡',
    listEmptyTitle: '還沒有軌跡',
    listEmptyBody: '記錄一段之後就會保存在這裡，只存在這台裝置上。',
    unnamed: '未命名軌跡',
    namePlaceholder: '為這條軌跡命名',
    nameHint: '去了哪裡，或這趟是為了什麼。留空就沿用日期。',
    nameSaved: '名稱已儲存',
    elevation: '高度',
    publish: '發布到動態',
    share: '分享這條軌跡',
    expand: '全螢幕開啟地圖',
    detailTitle: '記錄的軌跡',
    delete: '刪除這條軌跡',
    deleted: '軌跡已刪除',
    degradedNote: '這條軌跡有 {n}% 的訊號較弱，那些段落以虛線顯示；距離仍會計入，但該段路線僅供參考。',
  },

  shareCard: {
    heading: '分享',
    format: '格式',
    formatCard: '卡片',
    formatSticker: '貼圖',
    stickerHint: '透明背景 PNG。可以儲存，或複製後從鍵盤的剪貼簿貼上。',
    copy: '複製貼圖',
    copied: '已複製貼圖',
    copyFailed: '無法複製貼圖。',
    background: '背景',
    photo: '你的照片',
    elevation: '海拔剖面',
    choosePhoto: '選一張照片',
    lineColor: '路線顏色',
    lineWhite: '白色',
    lineGreen: '綠色',
    noPhotoAccess: 'Talan 需要讀取照片的權限。',
    share: '分享',
    save: '儲存圖片',
    saved: '已儲存到你的相簿',
    saveFailed: '無法儲存圖片。',
    shareFailed: '無法開啟分享選單。',
    rendering: '正在製作分享圖…',
    renderFailed: '無法製作分享圖。',
    noRoute: '這條軌跡沒有可以繪製的路線。',
    permanent: '圖片送出後就收不回來，送出前請先確認路線。',
  },
  badges: {
    firstClimb: '初登',
    regular: '常客',
    mountainFriend: '山友',
    traverser: '縱走者',
  },
};

export const dictionaries = { en, zh };
export type Language = keyof typeof dictionaries;
