import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import './Home.css'

const slides = ['/home7.png', '/header8.png', '/header9.png']
const bloodTypes = ['A+', 'B+', 'AB+', 'O+', 'A-', 'B-', 'AB-', 'O-']

const bloodInfo = {
  'A+': { donate: 'A+, AB+', receive: 'A+, A-, O+, O-' },
  'B+': { donate: 'B+, AB+', receive: 'B+, B-, O+, O-' },
  'AB+': { donate: 'AB+', receive: 'Everyone' },
  'O+': { donate: 'O+, A+, B+, AB+', receive: 'O+, O-' },
  'A-': { donate: 'A+, A-, AB+, AB-', receive: 'A-, O-' },
  'B-': { donate: 'B+, B-, AB+, AB-', receive: 'B-, O-' },
  'AB-': { donate: 'AB+, AB-', receive: 'AB-, A-, B-, O-' },
  'O-': { donate: 'Everyone', receive: 'O-' }
}

const actions = [
  { to: '/availability', icon: 'ri-search-line', title: 'Find blood', text: 'Check blood stock at banks near you.' },
  { to: '/camp/search', icon: 'ri-map-pin-line', title: 'Donation camps', text: 'Find a blood donation camp in your district.' },
  { to: '/donor/signup', icon: 'ri-user-heart-line', title: 'Become a donor', text: 'Register once and request donations online.' },
  { to: '/bank/registration', icon: 'ri-hospital-line', title: 'Register a blood bank', text: 'List your bank and manage its stock.' },
  { to: '/camp/registration', icon: 'ri-flag-line', title: 'Organise a camp', text: 'Register a camp so donors can find it.' }
]

const Home = () => {
  const [activeBlood, setActiveBlood] = useState('A+')
  const [currentSlide, setCurrentSlide] = useState(0)

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % slides.length)
    }, 6000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="home">
      <section className="home-hero">
        <div className="home-slider">
          <div className="home-slides" style={{ transform: `translateX(-${currentSlide * 100}%)` }}>
            {slides.map((slide, index) => (
              <img key={slide} src={slide} alt={index === 0 ? 'Donate blood, save lives' : ''} />
            ))}
          </div>
          <div className="home-dots">
            {slides.map((slide, index) => (
              <button
                key={slide}
                className={currentSlide === index ? 'active' : ''}
                onClick={() => setCurrentSlide(index)}
                aria-label={`Show slide ${index + 1}`}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="home-section">
        <div className="home-actions">
          {actions.map((a) => (
            <Link key={a.to} to={a.to} className="home-action">
              <span className="home-action-icon"><i className={a.icon}></i></span>
              <span className="home-action-title">{a.title}</span>
              <span className="home-action-text">{a.text}</span>
              <i className="ri-arrow-right-line home-action-arrow"></i>
            </Link>
          ))}
        </div>
      </section>

      <section className="home-section">
        <div className="home-compat">
          <div className="home-compat-body">
            <h2>Compatible blood types</h2>
            <p className="home-compat-lead">Pick a blood type to see who it can give to and receive from.</p>
            <div className="home-blood-types" role="tablist">
              {bloodTypes.map((type) => (
                <button
                  key={type}
                  role="tab"
                  aria-selected={activeBlood === type}
                  className={activeBlood === type ? 'active' : ''}
                  onClick={() => setActiveBlood(type)}
                >
                  {type}
                </button>
              ))}
            </div>
            <div className="home-compat-result">
              <div>
                <span className="home-compat-label"><i className="ri-arrow-right-up-line"></i> Can donate to</span>
                <strong>{bloodInfo[activeBlood].donate}</strong>
              </div>
              <div>
                <span className="home-compat-label"><i className="ri-arrow-left-down-line"></i> Can receive from</span>
                <strong>{bloodInfo[activeBlood].receive}</strong>
              </div>
            </div>
          </div>
          <div className="home-compat-img">
            <img src="/blood.webp" alt="" />
          </div>
        </div>
      </section>
    </div>
  )
}

export default Home
