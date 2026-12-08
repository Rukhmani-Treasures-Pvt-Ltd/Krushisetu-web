// Builds the sample database the admin panel runs on until the Django API exists.
// Dates are relative to the moment it is generated, so the panel always looks current.
import { DAY } from './format.js'
import { createRandom } from './random.js'
import {
  businessTypes, companyTypes, companyWords, crops, districts, districtNames, documentTypes, failureReasons, firstNames, grades,
  irrigationTypes, languages, paymentMethods, planSeed, purchaseVolumes, refundReasons, STATE, surnames,
} from './reference.js'

const pad = (n, width = 6) => String(n).padStart(width, '0')

export function seed(now = Date.now()) {
  const r = createRandom(20260916)
  const iso = (t) => new Date(Math.min(t, now)).toISOString()
  // Mostly recent: a few on every one of the last days, fewer further back.
  const recentDaysAgo = (max) => Math.floor(r.next() ** 1.25 * max)
  const at = (daysAgo) => now - daysAgo * DAY - r.int(0, 14 * 3600) * 1000
  const between = (from, to) => from + r.next() * Math.max(0, to - from)
  // A time after `from` within the last `days` days, slightly favouring recent ones.
  const recentAfter = (from, days) => {
    const start = Math.max(new Date(from).getTime(), now - days * DAY)
    return start + (now - start) * r.next() ** 0.8
  }

  const staff = [
    ['Pranav Deshmane', 'super_admin', 'active'],
    ['Sneha Kulkarni', 'operations', 'active'],
    ['Rohan Patil', 'support', 'active'],
    ['Neha Shah', 'finance', 'active'],
    ['Amit More', 'marketing', 'inactive'],
    ['Kiran Desai', 'operations', 'active'],
    ['Pooja Wagh', 'support', 'active'],
  ].map(([name, role, status], i) => ({
    id: `ST${pad(i + 1, 3)}`,
    name,
    email: `${name.split(' ')[0].toLowerCase()}@krushisetu.in`,
    phone: `98${r.digits(8)}`,
    role,
    status,
    lastLogin: iso(at(r.int(0, 3))),
    createdAt: iso(at(200 + i * 20)),
  }))
  const staffNames = staff.filter((s) => s.status === 'active').map((s) => s.name)

  // ---------- Farmers and buyers ----------
  const users = []
  let farmerNo = 100
  let buyerNo = 200
  function person(role) {
    const gender = r.chance(role === 'farmer' ? 0.82 : 0.75) ? 'male' : 'female'
    const name = `${r.pick(firstNames[gender])} ${r.pick(surnames)}`
    const district = role === 'buyer' && r.chance(0.2) ? 'Mumbai' : r.pick(districtNames.filter((d) => d !== 'Mumbai'))
    const taluka = r.pick(Object.keys(districts[district]))
    const daysAgo = recentDaysAgo(240)
    const joinedAt = at(daysAgo)
    const status = r.weighted([['active', 80], ['pending', daysAgo < 20 ? 30 : 4], ['inactive', 8], ['blocked', 3]])
    const lastLogin = r.chance(0.22) ? at(0) : between(joinedAt, now)
    const user = {
      id: role === 'farmer' ? `F${pad(++farmerNo)}` : `B${pad(++buyerNo)}`,
      role,
      name,
      gender: gender === 'male' ? 'Male' : 'Female',
      phone: `${r.pick(['9', '8', '7'])}${r.digits(9)}`,
      email: r.chance(role === 'buyer' ? 0.9 : 0.45) ? `${name.split(' ')[0].toLowerCase()}${r.int(1, 99)}@gmail.com` : '',
      dob: new Date(now - r.int(22, 62) * 365.25 * DAY).toISOString().slice(0, 10),
      state: STATE,
      district,
      taluka,
      village: r.pick(districts[district][taluka]),
      status,
      verified: status === 'active' ? r.chance(0.86) : false,
      joinedAt: iso(joinedAt),
      lastLogin: iso(lastLogin),
      loginCount: r.int(3, 90),
      source: r.weighted([['android', 62], ['web', 26], ['ios', 6], ['admin', 6]]),
      language: role === 'farmer' ? r.weighted([['Marathi', 70], ['Hindi', 20], ['English', 10]]) : r.pick(languages),
      planId: 'free',
      notes: [],
      documents: [],
    }
    if (role === 'farmer') {
      const grown = r.sample(crops.filter((c) => c.id !== 'mango' || r.chance(0.3)), r.int(1, 3))
      Object.assign(user, {
        primaryCrop: grown[0].id,
        otherCrops: grown.slice(1).map((c) => c.id),
        landAcres: r.int(1, 25),
        irrigation: r.pick(irrigationTypes),
        experience: r.int(2, 35),
        aadhaar: `XXXX-XXXX-${r.digits(4)}`,
      })
    } else {
      Object.assign(user, {
        company: `${r.pick(companyWords.first)} ${r.pick(companyWords.second)}`,
        businessType: r.pick(businessTypes),
        companyType: r.pick(companyTypes),
        gst: r.chance(0.7) ? `27${String.fromCharCode(65 + r.int(0, 25))}${r.digits(4)}${String.fromCharCode(65 + r.int(0, 25))}1Z${r.int(1, 9)}` : '',
        purchaseVolume: r.pick(purchaseVolumes),
        purchaseCategories: r.sample(['Vegetables', 'Fruits', 'Cereals', 'Pulses', 'Oilseeds', 'Spices'], r.int(1, 3)),
        altPhone: r.chance(0.3) ? `9${r.digits(9)}` : '',
      })
    }
    for (const type of documentTypes[role]) {
      if (!r.chance(type === 'Profile Photo' ? 0.6 : 0.8)) continue
      const slug = type.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/_$/, '')
      user.documents.push({
        id: `${user.id}-${slug}`,
        type,
        file: `${user.name.split(' ')[0].toLowerCase()}_${slug}.${type === 'Profile Photo' ? 'jpg' : 'pdf'}`,
        uploadedAt: iso(between(joinedAt, joinedAt + 5 * DAY)),
        status: user.verified ? r.weighted([['verified', 9], ['pending', 1]]) : r.weighted([['pending', 6], ['verified', 3], ['rejected', 1]]),
      })
    }
    return user
  }
  for (let i = 0; i < 420; i++) users.push(person('farmer'))
  for (let i = 0; i < 140; i++) users.push(person('buyer'))
  users.sort((a, b) => a.joinedAt.localeCompare(b.joinedAt))

  const farmers = users.filter((u) => u.role === 'farmer')
  const buyers = users.filter((u) => u.role === 'buyer')
  const activeFarmers = farmers.filter((u) => u.status === 'active')
  const activeBuyers = buyers.filter((u) => u.status === 'active')
  const cropPairs = crops.map((c) => [c, c.demand])
  const quantityFor = (crop, big) => (crop.unit === 'Ton' ? r.int(big ? 10 : 2, big ? 100 : 40) : r.int(big ? 50 : 10, big ? 500 : 200))
  const priceFor = (crop) => Math.round(r.int(crop.price[0], crop.price[1]) / 100) * 100
  const after = (iso1, iso2) => Math.max(new Date(iso1).getTime(), new Date(iso2 ?? 0).getTime())

  // ---------- Crop listings ----------
  const listings = []
  for (let i = 0; i < 900; i++) {
    const farmer = r.chance(0.9) ? r.pick(activeFarmers) : r.pick(farmers)
    const crop = r.chance(0.6) ? (crops.find((c) => c.id === farmer.primaryCrop) ?? r.weighted(cropPairs)) : r.weighted(cropPairs)
    const created = recentAfter(farmer.joinedAt, 150)
    const from = created + r.int(0, 15) * DAY
    const till = from + r.int(15, 60) * DAY
    const age = (now - created) / DAY
    let status = r.weighted([['active', 74], ['rejected', 5], ['inactive', 5], ['sold', 6], ['pending', 10]])
    if (status === 'pending' && age > 12) status = 'active'
    if (till < now && status === 'active') status = 'expired'
    const views = Math.round(r.int(20, 650) * Math.min(1, (age + 2) / 20))
    listings.push({
      id: '',
      farmerId: farmer.id,
      crop: crop.id,
      variety: r.pick(crop.varieties),
      category: crop.category,
      quantity: quantityFor(crop, false),
      unit: crop.unit,
      price: priceFor(crop),
      grade: r.weighted([['A Grade', 5], ['B Grade', 3], ['C Grade', 1], ['Export Quality', 1]]),
      district: farmer.district,
      taluka: farmer.taluka,
      availableFrom: new Date(from).toISOString().slice(0, 10),
      availableTill: new Date(till).toISOString().slice(0, 10),
      status,
      verified: status === 'active' || status === 'sold' ? r.chance(0.8) : false,
      createdAt: iso(created),
      views,
      inquiries: Math.round(views / r.int(8, 18)),
      photos: crop.image ? r.int(1, 3) : 0,
      negotiable: r.chance(0.6),
      description: `Fresh ${crop.name.toLowerCase()} (${r.pick(crop.varieties)}), ${r.pick(['good size', 'uniform size', 'well dried', 'freshly harvested'])}, suitable for ${r.pick(['wholesale', 'storage', 'export', 'retail'])}. ${r.pick(['Packing in 50 kg bags.', 'Loose loading available.', 'Pickup from farm.', 'Can deliver within 50 km.'])}`,
      rejectReason: status === 'rejected' ? r.pick(['Photos unclear', 'Price looks incorrect', 'Duplicate listing']) : '',
    })
  }
  listings.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach((l, i) => (l.id = `CL${pad(i + 1)}`))

  // ---------- Buyer requirements ----------
  const requirements = []
  for (let i = 0; i < 320; i++) {
    const buyer = r.chance(0.9) ? r.pick(activeBuyers) : r.pick(buyers)
    const crop = r.weighted(cropPairs)
    const created = recentAfter(buyer.joinedAt, 150)
    const requiredBy = created + r.int(7, 40) * DAY
    let status = r.weighted([['open', 38], ['matched', 30], ['in_progress', 14], ['closed', 18]])
    if (requiredBy < now && status !== 'closed') status = r.chance(0.7) ? 'closed' : status
    const candidates = farmers.filter((f) => f.primaryCrop === crop.id || f.otherCrops.includes(crop.id))
    const responders = r.sample(candidates.length ? candidates : farmers, r.int(status === 'open' ? 0 : 2, 12))
    const price = priceFor(crop)
    requirements.push({
      id: '',
      buyerId: buyer.id,
      crop: crop.id,
      variety: r.pick(crop.varieties),
      category: crop.category,
      quantity: quantityFor(crop, true),
      unit: crop.unit,
      price,
      grade: r.pick(grades),
      purchaseType: r.chance(0.7) ? 'One Time' : 'Recurring',
      requiredBy: new Date(requiredBy).toISOString().slice(0, 10),
      district: buyer.district,
      priority: r.chance(0.2),
      notifyFarmers: r.chance(0.6),
      status,
      createdAt: iso(created),
      description: `Require good quality ${crop.name.toLowerCase()}, ${r.pick(grades)}, for ${r.pick(['wholesale purchase', 'processing', 'export', 'retail chain'])}. ${r.pick(['Packing: 50 kg bags.', 'Regular supply preferred.', 'Delivery to our warehouse.', 'Payment within 7 days.'])}`,
      responses: responders.map((f) => ({
        farmerId: f.id,
        quantity: quantityFor(crop, false),
        price: Math.round((price * r.int(94, 104)) / 10000) * 100,
        status: r.weighted([['new', 4], ['in_discussion', 4], ['shortlisted', 2], ['rejected', 1]]),
        at: iso(between(created, Math.min(now, created + 10 * DAY))),
      })),
    })
  }
  requirements.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach((q, i) => (q.id = `BR${pad(i + 1)}`))

  // ---------- Connections ----------
  const stages = ['Initial Contact', 'Sample Shared', 'Price Negotiation', 'Quality Check', 'Pickup Planning', 'Payment']
  const connections = []
  for (let i = 0; i < 700; i++) {
    const fromRequirement = r.chance(0.25) && requirements.length
    const requirement = fromRequirement ? r.pick(requirements) : null
    const buyer = requirement ? users.find((u) => u.id === requirement.buyerId) : r.pick(activeBuyers)
    const listing = !requirement && r.chance(0.8) ? r.pick(listings) : null
    const farmer = listing ? users.find((u) => u.id === listing.farmerId) : r.pick(activeFarmers)
    const crop = crops.find((c) => c.id === (requirement?.crop ?? listing?.crop ?? farmer.primaryCrop))
    const created = recentAfter(Math.max(after(farmer.joinedAt, buyer.joinedAt), new Date(listing?.createdAt ?? requirement?.createdAt ?? 0).getTime()), 150)
    const age = (now - created) / DAY
    let status = r.weighted([['connected', 52], ['in_discussion', 18], ['requested', 10], ['closed', 12], ['cancelled', 8]])
    if (status === 'requested' && age > 6) status = r.chance(0.6) ? 'connected' : 'cancelled'
    const quantity = quantityFor(crop, r.chance(0.4))
    const price = listing?.price ?? requirement?.price ?? priceFor(crop)
    const updated = between(created, now)
    const followUps = status === 'requested' ? [] : Array.from({ length: r.int(0, 4) }, (_, k) => ({
      id: `${i}-${k}`,
      at: iso(between(created, now)),
      by: r.pick(staffNames),
      mode: r.pick(['Call', 'WhatsApp', 'Visit', 'Email']),
      remarks: r.pick(['Discussed price & supply date', 'Shared quality photos', 'Buyer confirmed interest', 'Final price & pickup planning', 'Farmer asked for advance', 'Sample dispatched']),
      status: 'completed',
    })).sort((a, b) => a.at.localeCompare(b.at))
    if (status === 'in_discussion' || (status === 'connected' && r.chance(0.4))) {
      followUps.push({ id: `${i}-next`, at: iso(now + r.int(1, 6) * DAY), by: r.pick(staffNames), mode: 'Call', remarks: 'Follow up on final price', status: 'pending' })
    }
    connections.push({
      id: '',
      farmerId: farmer.id,
      buyerId: buyer.id,
      listingId: listing?.id ?? '',
      requirementId: requirement?.id ?? '',
      crop: crop.id,
      quantity,
      unit: crop.unit,
      price,
      type: requirement ? 'requirement' : r.chance(0.9) ? 'direct' : 'referral',
      initiatedBy: r.chance(0.7) ? 'buyer' : 'farmer',
      status,
      stage: status === 'closed' ? 'Deal Closed' : status === 'cancelled' ? 'Cancelled' : r.pick(stages),
      createdAt: iso(created),
      updatedAt: iso(status === 'requested' ? created : updated),
      followUps,
      messages: status === 'requested' ? 0 : r.int(0, 24),
      remarks: r.chance(0.3) ? r.pick(['Farmer ready to supply from next week.', 'Buyer wants weekly supply.', 'Offline lead from mandi visit.']) : '',
    })
  }
  connections.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach((c, i) => (c.id = `CN${pad(i + 1)}`))

  // ---------- Subscriptions and payments ----------
  const plans = planSeed.map((p) => ({ ...p, benefits: [...p.benefits], createdAt: iso(now - 300 * DAY), discount: 0 }))
  const subscriptions = []
  const transactions = []
  const payment = (user, sub, amount, created, extra = {}) => {
    transactions.push({
      id: '',
      userId: user.id,
      subscriptionId: sub?.id ?? '',
      planId: sub?.planId ?? extra.planId,
      amount,
      method: r.weighted([['UPI', 62], ['Card', 18], ['Net Banking', 10], ['Wallet', 4], ['Bank Transfer', 6]]),
      status: 'successful',
      createdAt: iso(created),
      gatewayRef: `pay_${r.digits(4)}${String.fromCharCode(65 + r.int(0, 25))}${r.digits(6)}`,
      kind: 'subscription',
      ...extra,
    })
  }
  let subNo = 2400
  for (const user of users) {
    if (user.status === 'pending' || !r.chance(user.role === 'buyer' ? 0.7 : 0.5)) continue
    const options = plans.filter((p) => p.price > 0 && p.status === 'active' && (p.userType === 'both' || p.userType === user.role))
    let start = between(new Date(user.joinedAt).getTime(), Math.min(now, new Date(user.joinedAt).getTime() + 30 * DAY))
    for (let round = 0; round < 3 && start <= now; round++) {
      const plan = r.weighted(options.map((p) => [p, p.id === 'standard' ? 5 : p.id === 'basic' ? 4 : 2]))
      const end = new Date(start)
      end.setMonth(end.getMonth() + plan.months)
      const cancelled = r.chance(0.04)
      const sub = {
        id: `SUB${pad(++subNo, 7)}`,
        userId: user.id,
        planId: plan.id,
        start: iso(start),
        end: end.toISOString(),
        amount: plan.price,
        status: cancelled ? 'cancelled' : end.getTime() < now ? 'expired' : 'active',
        autoRenew: r.chance(0.35),
        renewedFrom: round ? subscriptions.at(-1).id : '',
      }
      subscriptions.push(sub)
      payment(user, sub, plan.price, start)
      if (sub.status === 'active') user.planId = plan.id
      if (!r.chance(0.55) || sub.status === 'cancelled') break
      start = end.getTime()
    }
  }
  // Failed, pending (manual proof) and refunded payments.
  for (let i = 0; i < 70; i++) {
    const user = r.pick(users)
    const plan = r.pick(plans.filter((p) => p.price > 0 && p.status === 'active'))
    payment(user, null, plan.price, at(recentDaysAgo(60)), { status: 'failed', failureReason: r.pick(failureReasons), planId: plan.id })
  }
  for (let i = 0; i < 26; i++) {
    const user = r.pick(users)
    const plan = r.pick(plans.filter((p) => p.price > 0 && p.status === 'active'))
    const manual = r.chance(0.7)
    payment(user, null, plan.price, at(r.int(0, 6)), {
      status: 'pending',
      planId: plan.id,
      method: manual ? r.pick(['UPI', 'Bank Transfer']) : r.pick(paymentMethods),
      proof: manual ? `proof_${r.digits(5)}.jpg` : '',
      review: manual ? (r.chance(0.8) ? 'pending_verification' : 'needs_review') : '',
    })
  }
  const paid = transactions.filter((t) => t.status === 'successful')
  for (const txn of r.sample(paid, 24)) {
    txn.refund = { reason: r.pick(refundReasons), requestedAt: iso(new Date(txn.createdAt).getTime() + r.int(1, 5) * DAY), status: r.weighted([['requested', 5], ['processed', 3], ['rejected', 1]]) }
    if (txn.refund.status === 'processed') txn.status = 'refunded'
  }
  transactions.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach((t, i) => (t.id = `TXN${8297000 + i * 7}`))

  // ---------- Content ----------
  const blogs = [
    ['Top 5 Crops for Higher Profit in 2026', 'Crop Guide', 'published'], ['How to Get the Best Price for Onion', 'Market Insights', 'published'],
    ['Sustainable Farming Practices', 'Farming Tips', 'draft'], ['Govt. Schemes for Farmers', 'Government', 'scheduled'],
    ['Drip Irrigation: A Beginner Guide', 'Farming Tips', 'published'], ['Storing Onions Without Losses', 'Farming Tips', 'published'],
    ['What Buyers Look for in Grapes', 'Market Insights', 'published'], ['Soybean Price Outlook', 'Market Insights', 'published'],
    ['Organic Certification Explained', 'Government', 'draft'], ['Using KrushiSetu to Sell Faster', 'Platform', 'published'],
  ].map(([title, category, status], i) => ({
    id: `BL${pad(i + 1, 3)}`, title, category, status, author: 'Admin', image: crops[(i + 2) % 10].image ?? crops[0].image,
    publishedAt: status === 'scheduled' ? iso(now + 4 * DAY).replace(/T.*/, '') : status === 'published' ? iso(at(r.int(1, 90))) : '',
    content: `${title}\n\nDiscover practical advice for farmers based on market demand, price trends and seasonal suitability.`,
  }))
  const faqs = [
    ['How do I list my crop?', 'Farmers', 'Open the app, tap Sell Crop, add details and photos, then publish.'],
    ['Is KrushiSetu free for farmers?', 'Farmers', 'Yes. The Free plan lets you list up to 3 crops. Paid plans add more listings and priority.'],
    ['How do buyers contact farmers?', 'Buyers', 'Buyers unlock a farmer contact from a listing using their plan or contact credits.'],
    ['How are listings verified?', 'General', 'Our team checks photos, price and farmer documents before a listing is marked verified.'],
    ['Can I get a refund?', 'Payments', 'Refund requests are reviewed within 3 working days as per the refund policy.'],
    ['Which payment methods are accepted?', 'Payments', 'UPI, cards, net banking and bank transfer.'],
  ].map(([question, category, answer], i) => ({ id: `FQ${pad(i + 1, 3)}`, question, category, answer, status: 'active' }))
  // ---------- Admin notifications and support ----------
  const latest = (list, n) => list.slice(-n).reverse()
  const notifications = [
    ...latest(users, 4).map((u) => ({ title: `New ${u.role} registration`, text: `${u.name} (${u.district})`, at: u.joinedAt, link: `/admin/${u.role}s/${u.id}`, kind: 'user' })),
    ...latest(listings.filter((l) => l.status === 'pending'), 3).map((l) => ({ title: 'Crop listing needs review', text: `${l.id} · ${l.quantity} ${l.unit}`, at: l.createdAt, link: `/admin/listings/${l.id}`, kind: 'listing' })),
    ...latest(transactions.filter((t) => t.status === 'failed'), 2).map((t) => ({ title: 'Payment failed', text: `${t.id} · ${t.failureReason}`, at: t.createdAt, link: `/admin/transactions/${t.id}`, kind: 'payment' })),
    ...latest(transactions.filter((t) => t.refund?.status === 'requested'), 2).map((t) => ({ title: 'Refund requested', text: `${t.id} · ${t.refund.reason}`, at: t.refund.requestedAt, link: '/admin/transactions/refunds', kind: 'payment' })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((n, i) => ({ ...n, id: `NT${pad(i + 1, 3)}`, read: i >= 3 }))
  const subjects = ['Unable to upload 7/12 document', 'Payment deducted but plan not active', 'Buyer not answering calls', 'How to change my crop price?', 'OTP not received', 'Want to delete my account', 'Listing rejected, why?', 'Refund status', 'Wrong district shown on profile', 'App crashes on photo upload']
  const tickets = Array.from({ length: 14 }, (_, i) => {
    const user = r.pick(users)
    const created = at(r.int(0, 20))
    const status = i < 5 ? r.pick(['open', 'open', 'in_progress']) : r.pick(['resolved', 'resolved', 'closed'])
    return {
      id: `TK${pad(1001 + i, 5)}`,
      userId: user.id,
      subject: r.pick(subjects),
      priority: r.weighted([['high', 2], ['medium', 5], ['low', 3]]),
      status,
      createdAt: iso(created),
      assignee: r.pick(staffNames),
      messages: [
        { from: 'user', text: 'Please help me with this issue as soon as possible.', at: iso(created) },
        ...(status === 'open' ? [] : [{ from: 'staff', by: r.pick(staffNames), text: 'Thank you for reaching out. We are looking into it.', at: iso(created + 3 * 3600000) }]),
      ],
    }
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  // ---------- Roles and settings ----------
  const all = (actions) => Object.fromEntries(['Dashboard', 'Users', 'Farmers', 'Buyers', 'Crop Listings', 'Buyer Requirements', 'Connections', 'Plans & Subscriptions', 'Transactions', 'Analytics', 'Reports', 'Content Management'].map((m) => [m, actions(m)]))
  const roles = [
    { id: 'super_admin', name: 'Super Admin', description: 'All permissions', permissions: all(() => ['view', 'add', 'edit', 'delete']), locked: true },
    { id: 'operations', name: 'Operations', description: 'Manage crops, listings, buyers', permissions: all((m) => (['Transactions'].includes(m) ? ['view'] : ['view', 'add', 'edit'])) },
    { id: 'support', name: 'Support', description: 'Help & user support', permissions: all((m) => (['Users', 'Farmers', 'Buyers', 'Connections'].includes(m) ? ['view', 'edit'] : ['view'])) },
    { id: 'finance', name: 'Finance', description: 'Payments, transactions, reports', permissions: all((m) => (['Transactions', 'Plans & Subscriptions', 'Reports'].includes(m) ? ['view', 'add', 'edit'] : ['view'])) },
    { id: 'marketing', name: 'Marketing', description: 'Listings, content, notifications', permissions: all((m) => (['Content Management'].includes(m) ? ['view', 'add', 'edit', 'delete'] : ['Analytics', 'Reports', 'Dashboard', 'Crop Listings'].includes(m) ? ['view'] : [])) },
  ]

  // Only the payout details are still used (Settlements page).
  const settings = { payout: { cycle: 'Weekly', minimum: 1000, account: 'HDFC Bank •••• 4521' } }

  const savedReports = [
    { id: 'RP001', name: 'Monthly Revenue Report', type: 'revenue', range: 'This Month', createdAt: iso(at(7)) },
    { id: 'RP002', name: 'Crop Demand Analysis', type: 'requirements', range: 'Last 30 Days', createdAt: iso(at(10)) },
    { id: 'RP003', name: 'Active Subscriptions', type: 'subscriptions', range: 'Last 30 Days', createdAt: iso(at(13)) },
    { id: 'RP004', name: 'User Growth Report', type: 'users', range: 'Last 90 Days', createdAt: iso(at(18)) },
  ]

  for (const user of r.sample(users, 30)) user.notes.push({ id: `${user.id}-n1`, text: r.pick(['Called to verify land record.', 'Prefers WhatsApp contact.', 'Asked about Premium plan.', 'Documents re-uploaded.']), by: r.pick(staffNames), at: iso(between(new Date(user.joinedAt).getTime(), now)) })

  return {
    version: 2,
    generatedAt: new Date(now).toISOString(),
    users, listings, requirements, connections, plans, subscriptions, transactions,
    blogs, faqs,
    notifications, tickets, staff, roles, settings, savedReports,
  }
}
