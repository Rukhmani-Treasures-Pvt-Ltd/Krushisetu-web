// Notifications (lib/notifications.js): the page and bell text, and one sentence per kind.
// Each kind gets the notification's `data` and `f`, formatters in the reader's language:
// f.qty(50, 'quintal') -> "50 Quintal", f.money(1900) -> "₹1,900", f.date('2026-12-20') -> "20 Dec",
// f.time(iso) -> "6:30 pm". Words that may be empty (district, reason) are left out when they are.

const en = {
  title: 'Notifications',
  all: 'All',
  unread: 'Unread',
  markAllRead: 'Mark all as read',
  markRead: 'Mark as read',
  markUnread: 'Mark as unread',
  remove: 'Delete',
  seeAll: 'See all notifications',
  loadMore: 'Show more',
  loading: 'Loading notifications…',
  loadError: 'Could not load notifications. Check your internet connection.',
  retry: 'Try again',
  empty: 'No notifications yet',
  emptyUnread: "You're all caught up",
  emptyText: 'Offers, buyers who take your number and messages from KrushiSetu appear here.',
  unreadCount: (n) => (n === 1 ? '1 unread' : `${n} unread`),
  bellLabel: (n) => (n ? `Notifications, ${n} unread` : 'Notifications'),
  profileText: 'Offers, contacts and updates',
  kinds: {
    offer: (d, f) => ({
      title: d.changed ? `Offer changed: ${d.crop}` : `New offer: ${d.crop}`,
      text: `${d.district ? `A farmer from ${d.district}` : 'A farmer'} offers ${f.qty(d.quantity, d.unit)} at ${f.money(d.price)} per ${f.unit(d.unit)}.`,
    }),
    requirement_status: (d) => ({
      title: { hidden: 'Your requirement was hidden', closed: 'Your requirement was closed', open: 'Your requirement is open again' }[d.status] ?? 'Your requirement changed',
      text: d.reason ? `${d.crop}. Reason: ${d.reason}` : d.crop,
    }),
    requirement_ending: (d, f) => ({
      title: `Your requirement ends on ${f.date(d.neededBy)}`,
      text: `${d.crop}: farmers cannot send offers after that. Change the date if you still need it.`,
    }),
    credits: (d) => ({
      title: d.change > 0 ? `${d.change} contact credit${d.change === 1 ? '' : 's'} added` : `${-d.change} contact credit${d.change === -1 ? '' : 's'} removed`,
      text: `You now have ${d.balance}.${d.note ? ` ${d.note}` : ''}`,
    }),
    contact_taken: (d) => ({
      title: 'A buyer took your number',
      text: `${d.district ? `A buyer from ${d.district}` : 'A buyer'} got your number for ${d.crop}. Expect a call.`,
    }),
    requirement_match: (d, f) => ({
      title: d.sameCrop ? `A buyer needs ${d.crop}` : `A buyer near you needs ${d.crop}`,
      text: `${f.qty(d.quantity, d.unit)} in ${d.district} by ${f.date(d.neededBy)}. Send an offer.`,
    }),
    listing_status: (d) => ({
      title: { active: 'Your listing is live again', inactive: 'Your listing was hidden', rejected: 'Your listing was rejected', sold: 'Your listing was marked sold' }[d.status] ?? 'Your listing changed',
      text: d.reason ? `${d.crop}. Reason: ${d.reason}` : d.crop,
    }),
    boost_ending: (d, f) => ({ title: 'Your boost ends soon', text: `${d.crop}: the boost ends at ${f.time(d.until)}. Extend it to stay on top.` }),
    boost_ended: (d) => ({ title: 'Your boost ended', text: `${d.crop}: see how many buyers saw it.` }),
    broadcast: (d) => ({ title: d.title, text: d.message }),
    ticket_reply: (d) => ({ title: d.resolved ? 'Support answered and solved your question' : 'Support answered your question', text: d.subject }),
    ticket_status: (d) => ({ title: d.status === 'closed' ? 'Your question was closed' : 'Your question was marked solved', text: `${d.subject}. Write again if you still need help.` }),
    payment_refunded: (d, f) => ({
      title: `Refund of ${f.money(d.amount)}${d.test ? ' (test payment)' : ''}`,
      text:
        d.kind === 'boost'
          ? `Your boost${d.crop ? ` for ${d.crop}` : ''} was refunded and has ended.`
          : `Your contact pack payment was refunded.${d.credits ? ` ${d.credits} unused credit${d.credits === 1 ? ' was' : 's were'} removed.` : ''}`,
    }),
  },
  fallback: { title: 'Update from KrushiSetu', text: '' },
}

const hi = {
  title: 'सूचनाएँ',
  all: 'सभी',
  unread: 'नहीं पढ़ी',
  markAllRead: 'सब पढ़ी हुई करें',
  markRead: 'पढ़ी हुई करें',
  markUnread: 'नहीं पढ़ी करें',
  remove: 'हटाएँ',
  seeAll: 'सभी सूचनाएँ देखें',
  loadMore: 'और दिखाएँ',
  loading: 'सूचनाएँ लोड हो रही हैं…',
  loadError: 'सूचनाएँ लोड नहीं हो सकीं। इंटरनेट कनेक्शन जाँचें।',
  retry: 'फिर से कोशिश करें',
  empty: 'अभी कोई सूचना नहीं',
  emptyUnread: 'सब पढ़ लिया गया है',
  emptyText: 'ऑफ़र, आपका नंबर लेने वाले खरीदार और कृषिसेतु के संदेश यहाँ दिखेंगे।',
  unreadCount: (n) => `${n} नहीं पढ़ी`,
  bellLabel: (n) => (n ? `सूचनाएँ, ${n} नहीं पढ़ी` : 'सूचनाएँ'),
  profileText: 'ऑफ़र, संपर्क और अपडेट',
  kinds: {
    offer: (d, f) => ({
      title: d.changed ? `ऑफ़र बदला: ${d.crop}` : `नया ऑफ़र: ${d.crop}`,
      text: `${d.district ? `${d.district} के एक किसान` : 'एक किसान'} ${f.qty(d.quantity, d.unit)} ${f.money(d.price)} प्रति ${f.unit(d.unit)} पर दे रहे हैं।`,
    }),
    requirement_status: (d) => ({
      title: { hidden: 'आपकी ज़रूरत छिपा दी गई', closed: 'आपकी ज़रूरत बंद कर दी गई', open: 'आपकी ज़रूरत फिर से खुली है' }[d.status] ?? 'आपकी ज़रूरत बदली गई',
      text: d.reason ? `${d.crop}। कारण: ${d.reason}` : d.crop,
    }),
    requirement_ending: (d, f) => ({
      title: `आपकी ज़रूरत ${f.date(d.neededBy)} को खत्म होगी`,
      text: `${d.crop}: इसके बाद किसान ऑफ़र नहीं भेज सकेंगे। अगर अब भी चाहिए तो तारीख बदलें।`,
    }),
    credits: (d) => ({
      title: d.change > 0 ? `${d.change} संपर्क क्रेडिट जोड़े गए` : `${-d.change} संपर्क क्रेडिट हटाए गए`,
      text: `अब आपके पास ${d.balance} हैं।${d.note ? ` ${d.note}` : ''}`,
    }),
    contact_taken: (d) => ({
      title: 'एक खरीदार ने आपका नंबर लिया',
      text: `${d.district ? `${d.district} के एक खरीदार` : 'एक खरीदार'} ने ${d.crop} के लिए आपका नंबर लिया। कॉल आ सकता है।`,
    }),
    requirement_match: (d, f) => ({
      title: d.sameCrop ? `एक खरीदार को ${d.crop} चाहिए` : `आपके पास के एक खरीदार को ${d.crop} चाहिए`,
      text: `${d.district} में ${f.date(d.neededBy)} तक ${f.qty(d.quantity, d.unit)}। ऑफ़र भेजें।`,
    }),
    listing_status: (d) => ({
      title: { active: 'आपकी लिस्टिंग फिर से दिख रही है', inactive: 'आपकी लिस्टिंग छिपा दी गई', rejected: 'आपकी लिस्टिंग अस्वीकार हुई', sold: 'आपकी लिस्टिंग बिकी हुई मानी गई' }[d.status] ?? 'आपकी लिस्टिंग बदली गई',
      text: d.reason ? `${d.crop}। कारण: ${d.reason}` : d.crop,
    }),
    boost_ending: (d, f) => ({ title: 'आपका बूस्ट जल्द खत्म होगा', text: `${d.crop}: बूस्ट ${f.time(d.until)} पर खत्म होगा। ऊपर बने रहने के लिए बढ़ाएँ।` }),
    boost_ended: (d) => ({ title: 'आपका बूस्ट खत्म हुआ', text: `${d.crop}: देखें कितने खरीदारों ने इसे देखा।` }),
    broadcast: (d) => ({ title: d.title, text: d.message }),
    ticket_reply: (d) => ({ title: d.resolved ? 'सहायता टीम ने जवाब दिया और समस्या हल की' : 'सहायता टीम ने आपके सवाल का जवाब दिया', text: d.subject }),
    ticket_status: (d) => ({ title: d.status === 'closed' ? 'आपका सवाल बंद किया गया' : 'आपका सवाल हल माना गया', text: `${d.subject}। अगर अभी भी मदद चाहिए तो फिर लिखें।` }),
    payment_refunded: (d, f) => ({
      title: `${f.money(d.amount)} का रिफंड${d.test ? ' (टेस्ट भुगतान)' : ''}`,
      text:
        d.kind === 'boost'
          ? `${d.crop ? `${d.crop} के लिए ` : ''}आपका बूस्ट रिफंड हुआ और खत्म हो गया।`
          : `आपके कॉन्टैक्ट पैक का भुगतान रिफंड हुआ।${d.credits ? ` ${d.credits} बचे हुए क्रेडिट हटाए गए।` : ''}`,
    }),
  },
  fallback: { title: 'कृषिसेतु से अपडेट', text: '' },
}

const mr = {
  title: 'सूचना',
  all: 'सर्व',
  unread: 'न वाचलेल्या',
  markAllRead: 'सर्व वाचलेल्या करा',
  markRead: 'वाचलेली करा',
  markUnread: 'न वाचलेली करा',
  remove: 'काढा',
  seeAll: 'सर्व सूचना पाहा',
  loadMore: 'आणखी दाखवा',
  loading: 'सूचना लोड होत आहेत…',
  loadError: 'सूचना लोड होऊ शकल्या नाहीत. इंटरनेट कनेक्शन तपासा.',
  retry: 'पुन्हा प्रयत्न करा',
  empty: 'अजून कोणतीही सूचना नाही',
  emptyUnread: 'सर्व वाचून झाले',
  emptyText: 'ऑफर, तुमचा नंबर घेणारे खरेदीदार आणि कृषिसेतूचे संदेश इथे दिसतील.',
  unreadCount: (n) => `${n} न वाचलेल्या`,
  bellLabel: (n) => (n ? `सूचना, ${n} न वाचलेल्या` : 'सूचना'),
  profileText: 'ऑफर, संपर्क आणि अपडेट',
  kinds: {
    offer: (d, f) => ({
      title: d.changed ? `ऑफर बदलली: ${d.crop}` : `नवी ऑफर: ${d.crop}`,
      text: `${d.district ? `${d.district} मधील एक शेतकरी` : 'एक शेतकरी'} ${f.qty(d.quantity, d.unit)} ${f.money(d.price)} प्रति ${f.unit(d.unit)} दराने देत आहेत.`,
    }),
    requirement_status: (d) => ({
      title: { hidden: 'तुमची गरज लपवली गेली', closed: 'तुमची गरज बंद केली गेली', open: 'तुमची गरज पुन्हा सुरू आहे' }[d.status] ?? 'तुमची गरज बदलली',
      text: d.reason ? `${d.crop}. कारण: ${d.reason}` : d.crop,
    }),
    requirement_ending: (d, f) => ({
      title: `तुमची गरज ${f.date(d.neededBy)} रोजी संपेल`,
      text: `${d.crop}: त्यानंतर शेतकरी ऑफर पाठवू शकणार नाहीत. अजून हवे असल्यास तारीख बदला.`,
    }),
    credits: (d) => ({
      title: d.change > 0 ? `${d.change} संपर्क क्रेडिट जोडले` : `${-d.change} संपर्क क्रेडिट काढले`,
      text: `आता तुमच्याकडे ${d.balance} आहेत.${d.note ? ` ${d.note}` : ''}`,
    }),
    contact_taken: (d) => ({
      title: 'एका खरेदीदाराने तुमचा नंबर घेतला',
      text: `${d.district ? `${d.district} मधील एका खरेदीदाराने` : 'एका खरेदीदाराने'} ${d.crop} साठी तुमचा नंबर घेतला. कॉल येऊ शकतो.`,
    }),
    requirement_match: (d, f) => ({
      title: d.sameCrop ? `एका खरेदीदाराला ${d.crop} हवे आहे` : `तुमच्या जवळच्या खरेदीदाराला ${d.crop} हवे आहे`,
      text: `${d.district} मध्ये ${f.date(d.neededBy)} पर्यंत ${f.qty(d.quantity, d.unit)}. ऑफर पाठवा.`,
    }),
    listing_status: (d) => ({
      title: { active: 'तुमची लिस्टिंग पुन्हा दिसत आहे', inactive: 'तुमची लिस्टिंग लपवली गेली', rejected: 'तुमची लिस्टिंग नाकारली गेली', sold: 'तुमची लिस्टिंग विकली गेली असे नोंदवले' }[d.status] ?? 'तुमची लिस्टिंग बदलली',
      text: d.reason ? `${d.crop}. कारण: ${d.reason}` : d.crop,
    }),
    boost_ending: (d, f) => ({ title: 'तुमचा बूस्ट लवकरच संपेल', text: `${d.crop}: बूस्ट ${f.time(d.until)} वाजता संपेल. वर राहण्यासाठी वाढवा.` }),
    boost_ended: (d) => ({ title: 'तुमचा बूस्ट संपला', text: `${d.crop}: किती खरेदीदारांनी पाहिले ते पाहा.` }),
    broadcast: (d) => ({ title: d.title, text: d.message }),
    ticket_reply: (d) => ({ title: d.resolved ? 'मदत टीमने उत्तर दिले आणि समस्या सोडवली' : 'मदत टीमने तुमच्या प्रश्नाला उत्तर दिले', text: d.subject }),
    ticket_status: (d) => ({ title: d.status === 'closed' ? 'तुमचा प्रश्न बंद केला' : 'तुमचा प्रश्न सुटला असे नोंदवले', text: `${d.subject}. अजून मदत हवी असल्यास पुन्हा लिहा.` }),
    payment_refunded: (d, f) => ({
      title: `${f.money(d.amount)} परत केले${d.test ? ' (टेस्ट पेमेंट)' : ''}`,
      text:
        d.kind === 'boost'
          ? `${d.crop ? `${d.crop} साठीचा ` : ''}तुमचा बूस्ट परत केला गेला आणि संपला.`
          : `तुमच्या कॉन्टॅक्ट पॅकचे पेमेंट परत केले गेले.${d.credits ? ` ${d.credits} न वापरलेले क्रेडिट काढले.` : ''}`,
    }),
  },
  fallback: { title: 'कृषिसेतूकडून अपडेट', text: '' },
}

export const notificationText = { en, hi, mr }
