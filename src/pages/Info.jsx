import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { api } from '../shop/api'
import { Notice } from '../shop/Layout'

export function About() {
  return (
    <section className="page">
      <header className="page__head">
        <h1>One shoe, done properly.</h1>
        <p>Veloce started with a simple brief: make a running shoe light enough that you stop noticing it.</p>
      </header>
      <div className="about">
        <img src="/products/street-angle.png" alt="The Veloce One in Carbon" />
        <div className="prose">
          <h2>Why only one model</h2>
          <p>Most ranges grow until nobody can tell the shoes apart. We went the other way. The Veloce One is a single chassis, a knit upper on a one-piece foam sole, that we keep refining instead of replacing.</p>
          <h2>How it is built</h2>
          <p>The upper is knitted in one piece, so there are no seams over the toes. The sole is a single slab of foam, siped diagonally for grip. Fewer parts means less weight and fewer things to go wrong.</p>
          <h2>How we sell it</h2>
          <p>Direct, from this site, with free returns for 30 days. Run in them first. If they are not right, send them back.</p>
          <Link className="btn" to="/shop">Shop the Veloce One</Link>
        </div>
      </div>
    </section>
  )
}

const FAQ = [
  ['How long does delivery take?', 'Orders leave our warehouse in 1 to 2 working days. Delivery usually takes 3 to 5 working days after that.'],
  ['What does shipping cost?', 'A flat rate applies to smaller orders and shipping is free above the amount shown at the top of the site. The exact cost is always shown in your bag before you pay.'],
  ['Can I return or exchange?', 'Yes. You have 30 days from delivery. Shoes can be worn indoors to check the fit. Contact us with your order number and we will send a return label.'],
  ['How do I pay?', 'By card through our secure payment page, or with cash on delivery where it is offered at checkout.'],
  ['Which size should I pick?', 'The Veloce One fits true to size. If you are between sizes, go half a size up.'],
]

export function Help() {
  return (
    <section className="page page--narrow">
      <header className="page__head">
        <h1>Shipping and returns</h1>
        <p>The short answers. For anything else, write to us.</p>
      </header>
      <div className="faq">
        {FAQ.map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
      <Link className="btn btn--ghost" to="/contact">Contact us</Link>
    </section>
  )
}

export function Contact() {
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' })
  const [state, setState] = useState({})
  const submit = async (e) => {
    e.preventDefault()
    setState({ busy: true })
    try {
      await api.post('/contact', form)
      setState({ done: true })
    } catch (err) {
      setState({ error: err.message })
    }
  }
  const field = (key, label, props = {}) => (
    <div className={`input${props.full ? ' input--full' : ''}`}>
      <label htmlFor={`c-${key}`}>{label}</label>
      {props.area ? (
        <textarea id={`c-${key}`} rows="6" required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
      ) : (
        <input id={`c-${key}`} type={props.type || 'text'} required={props.required !== false} autoComplete={props.auto} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
      )}
    </div>
  )
  return (
    <section className="page page--narrow">
      <header className="page__head">
        <h1>Contact</h1>
        <p>Questions about sizing, an order or a return. We reply within one working day.</p>
      </header>
      {state.done ? (
        <Notice kind="ok">Thanks, your message is with us. We will reply by email.</Notice>
      ) : (
        <form className="form-grid" onSubmit={submit}>
          {field('name', 'Name', { auto: 'name' })}
          {field('email', 'Email', { type: 'email', auto: 'email' })}
          {field('subject', 'Subject (optional)', { full: true, required: false })}
          {field('message', 'Message', { full: true, area: true })}
          <div className="input input--full"><button className="btn" disabled={state.busy}>{state.busy ? 'Sending...' : 'Send message'}</button></div>
          {state.error && <Notice>{state.error}</Notice>}
        </form>
      )}
    </section>
  )
}

// Address, hours and phone come from Admin > Settings, so they are never hard-coded here.
export function Stores() {
  const config = useOutletContext()
  const store = config?.store
  const filled = store && (store.address || store.hours || store.phone)
  return (
    <section className="page">
      <header className="page__head">
        <h1>Visit the outlet</h1>
        <p>Every finish on the wall, every size in the back, and someone to check the fit with you.</p>
      </header>
      <div className="about">
        <img src="/products/ember-angle.png" alt="The Veloce One in Ember" />
        <div className="prose">
          {filled ? (
            <dl className="facts">
              {store.address && (
                <div>
                  <dt>Address</dt>
                  <dd>{store.address}</dd>
                </div>
              )}
              {store.hours && (
                <div>
                  <dt>Hours</dt>
                  <dd>{store.hours}</dd>
                </div>
              )}
              {store.phone && (
                <div>
                  <dt>Phone</dt>
                  <dd><a className="link" href={`tel:${store.phone.replace(/[^+\d]/g, '')}`}>{store.phone}</a></dd>
                </div>
              )}
            </dl>
          ) : (
            <p>Our opening hours and address are on their way. Until then, write to us and we will help you find your size.</p>
          )}
          <h2>What to expect</h2>
          <p>Sit down, tell us your usual size, and we will bring that pair and the half size either side. Walk the floor in them. If they are right, pay at the till by card or cash and wear them out.</p>
          <div className="row">
            {store?.mapUrl && <a className="btn" href={store.mapUrl} target="_blank" rel="noreferrer">Get directions</a>}
            <Link className="btn btn--ghost" to="/contact">Contact us</Link>
          </div>
        </div>
      </div>
    </section>
  )
}

function Legal({ title, intro, sections }) {
  return (
    <section className="page page--narrow">
      <header className="page__head">
        <h1>{title}</h1>
        <p>{intro}</p>
      </header>
      <div className="prose">
        {sections.map(([heading, body]) => (
          <div key={heading}>
            <h2>{heading}</h2>
            <p>{body}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

export function Privacy() {
  return (
    <Legal
      title="Privacy"
      intro="What we collect when you shop here, and what we do with it."
      sections={[
        ['What we collect', 'When you place an order we store your name, email, phone number, delivery address and what you bought. If you write to us or leave a review we store that message. If you join the mailing list we store your email address.'],
        ['What we do not collect', 'We never see or store your card number. Card payments are handled on the payment provider’s own secure page.'],
        ['How we use it', 'To deliver your order, answer your questions, handle returns and, if you asked for it, tell you about new shoes. We do not sell or rent your details to anyone.'],
        ['On your device', 'Your bag and saved shoes are kept in your browser so they are still there when you come back. Nothing is used to track you across other sites.'],
        ['Your choices', 'You can ask us for a copy of your details, to correct them or to delete them. Use the contact page and include your order number or email address.'],
      ]}
    />
  )
}

export function Terms() {
  return (
    <Legal
      title="Terms of sale"
      intro="The plain rules for buying from this site."
      sections={[
        ['Orders', 'An order is confirmed when you see the confirmation page. If something is out of stock or priced in error we will tell you and refund anything you have paid.'],
        ['Prices and payment', 'Prices are shown before you pay and include what is stated at checkout. You can pay by card or, where offered, with cash on delivery.'],
        ['Delivery', 'Orders leave us in 1 to 2 working days. Delivery times after that depend on the courier and your address.'],
        ['Returns and refunds', 'You have 30 days from delivery to return a pair that has only been worn indoors. Refunds go back to the original payment method once the shoes reach us.'],
        ['Faults', 'If a pair is faulty, tell us within a reasonable time and we will replace it or refund you.'],
        ['Contact', 'Questions about an order or these terms can be sent through the contact page.'],
      ]}
    />
  )
}

export function NotFound() {
  return (
    <section className="page page--narrow">
      <header className="page__head">
        <h1>Page not found</h1>
        <p>That link does not lead anywhere. The shoes are still where we left them.</p>
      </header>
      <Link className="btn" to="/shop">Shop all shoes</Link>
    </section>
  )
}
