import {
  ArrowLeft,
  ArrowRight,
  Award,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardEdit,
  Compass,
  Lightbulb,
  MapPin,
  MessagesSquare,
  MousePointerClick,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import './AthleteTutorial.css'

// Where each page lives: on phones some pages sit under the "More" button.
const WHERE = {
  tournaments: {
    phone: 'Events in the bottom bar',
    desktop: 'Tournaments & Events in the top menu',
  },
  calendar: { phone: 'Calendar in the bottom bar', desktop: 'Calendar in the top menu' },
  messages: { phone: 'More → Messages', desktop: 'Messages in the top menu' },
  'my-profile': { phone: 'More → My Profile', desktop: 'My Profile in the top menu' },
  'new-member-guide': { phone: 'More → Team Guide', desktop: 'Team Guide in the top menu' },
}

// Each step can open a page (`tab`) and walk through `tasks` on it. The current
// task's `target` is highlighted on the page. Tasks with `click: true` tick
// themselves off when the person taps the highlighted element; the others are
// "look here" tasks that stay highlighted.
const STEPS = [
  {
    id: 'welcome',
    icon: Sparkles,
    tone: 'blue',
    eyebrow: 'Welcome',
    title: 'Welcome to the MAT Competition Team app',
    intro:
      'This tour opens each page for you and highlights what to look at. Tap around as you go, then press Next when you’re ready.',
    points: [
      'You can shrink the tour with the arrow at the top if it’s in the way.',
      'Managing more than one athlete? Use the athlete switcher at the top of the page to change who you’re viewing.',
    ],
  },
  {
    id: 'tournaments',
    tab: 'tournaments',
    icon: Trophy,
    tone: 'gold',
    eyebrow: 'Tournaments & Events',
    title: 'Find and sign up for tournaments and events',
    intro:
      'Upcoming lists every tournament, seminar, training and camp you can sign up for. Each card shows its type.',
    tasks: [
      {
        text: 'Tap a card to open its details',
        target: '.mat-tournament-grid, .mat-tournament-empty',
        click: true,
      },
      {
        text: 'Check the dates, fees, deadline and your events here',
        target: '.mat-tournament-detail',
      },
    ],
    tip: 'To sign up, register on its own sign-up page, then come back, tick what you entered and press Registered. Only tournaments count towards your results and Trophy Case.',
  },
  {
    id: 'results',
    tab: 'tournaments',
    icon: ClipboardEdit,
    tone: 'green',
    eyebrow: 'Tournaments & Events · History',
    title: 'Update results from past tournaments',
    intro: 'Missing a medal or need to fix a result? You can report it yourself.',
    tasks: [
      {
        text: 'Tap History to see past tournaments',
        target: '.mat-tournament-tabs button:nth-child(2)',
        click: true,
      },
      {
        text: 'Tap a tournament you competed in',
        target: '.mat-tournament-grid, .mat-tournament-empty',
        click: true,
      },
      {
        text: 'Under Report My Results, press Add or Correct Results, choose your result, then Send for Approval',
        target: '.mat-result-submission',
      },
    ],
    tip: 'A team admin reviews every change before it appears on your record. While it’s waiting you can withdraw it if you made a mistake.',
  },
  {
    id: 'calendar',
    tab: 'calendar',
    icon: CalendarDays,
    tone: 'blue',
    eyebrow: 'Calendar',
    title: 'Keep track of the team schedule',
    intro: 'Team events and tournaments all appear on one calendar.',
    tasks: [
      {
        text: 'Use the arrows to change month, or Today to jump back',
        target: '.mat-calendar-navigation',
        click: true,
      },
      { text: 'Tap a day to see what’s on', target: '.mat-calendar-grid', click: true },
      { text: 'The side panel lists the events for that day', target: '.mat-calendar-sidebar' },
    ],
  },
  {
    id: 'messages',
    tab: 'messages',
    icon: MessagesSquare,
    tone: 'purple',
    eyebrow: 'Messages',
    title: 'Talk with the team',
    intro: 'A red number means something new is waiting.',
    tasks: [
      {
        text: 'Discussions: team topics. Tap one to read and comment',
        target: '.mat-messaging-section-tabs button:nth-child(1)',
        click: true,
      },
      {
        text: 'Direct Messages: private conversations with coaches and teammates',
        target: '.mat-messaging-section-tabs button:nth-child(2)',
        click: true,
      },
    ],
    tip: 'A short pop-up also appears when a new message arrives while you’re using the app.',
  },
  {
    id: 'profile',
    tab: 'my-profile',
    icon: Award,
    tone: 'red',
    eyebrow: 'My Profile',
    title: 'Your profile and Trophy Case',
    intro: 'Your profile has two tabs.',
    tasks: [
      {
        text: 'Overview: your details, career summary, milestones and results timeline',
        target: '.mat-profile-tabs button:nth-child(1)',
        click: true,
      },
      {
        text: 'Trophy Case: achievements you’ve unlocked and your progress',
        target: '.mat-profile-tabs button:nth-child(2)',
        click: true,
      },
    ],
    tip: 'Results you report show up here once a team admin approves them.',
  },
  {
    id: 'guide',
    tab: 'new-member-guide',
    icon: ShieldCheck,
    tone: 'teal',
    eyebrow: 'Team Guide',
    title: 'Everything new competitors need to know',
    intro: 'Registration steps, forms, weight classes, tournament day and a glossary.',
    tasks: [{ text: 'Tap any topic to open it', target: '.mat-guide-tabs', click: true }],
  },
  {
    id: 'done',
    icon: Check,
    tone: 'green',
    eyebrow: 'All set',
    title: 'You’re ready to go',
    intro: 'That’s the tour. Good luck at your next tournament!',
    points: [
      'Check Tournaments regularly so you don’t miss a registration deadline.',
      'Report your results after each tournament so your Trophy Case stays up to date.',
    ],
    tip: 'To see this tour again, open the account menu (the person icon, top right) and choose App Tour.',
  },
]

const PHONE_QUERY = '(max-width: 700px)'

function useIsPhone() {
  const [isPhone, setIsPhone] = useState(() => window.matchMedia?.(PHONE_QUERY).matches ?? false)

  useEffect(() => {
    const media = window.matchMedia?.(PHONE_QUERY)
    if (!media) return undefined
    const update = () => setIsPhone(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return isPhone
}

// Finds the first visible element matching `selector`.
function findTarget(selector) {
  if (!selector) return null
  return (
    [...document.querySelectorAll(selector)].find((element) => {
      const rect = element.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0
    }) || null
  )
}

// Draws a glowing outline that follows the target element as the page scrolls,
// loads or changes size. Scrolls the element into view the first time it appears.
function Spotlight({ selector, isPhone }) {
  const [rect, setRect] = useState(null)

  useEffect(() => {
    let frame = 0
    let scrolledTo = null
    let last = null

    const tick = () => {
      const element = findTarget(selector)

      if (element && element !== scrolledTo) {
        scrolledTo = element
        element.style.scrollMarginTop = isPhone ? '84px' : '110px'
        element.style.scrollMarginBottom = isPhone ? '48vh' : '40px'
        element.scrollIntoView({ behavior: 'smooth', block: isPhone ? 'start' : 'center' })
      }

      const box = element?.getBoundingClientRect()
      const key = box ? `${box.top}|${box.left}|${box.width}|${box.height}` : ''
      if (key !== last) {
        last = key
        setRect(box ? { top: box.top, left: box.left, width: box.width, height: box.height } : null)
      }

      frame = window.requestAnimationFrame(tick)
    }

    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [selector, isPhone])

  if (!selector || !rect) return null

  const pad = 6
  return (
    <div
      className="mat-tour-spotlight"
      aria-hidden="true"
      style={{
        top: rect.top - pad,
        left: rect.left - pad,
        width: rect.width + pad * 2,
        height: rect.height + pad * 2,
      }}
    />
  )
}

// onClose(hideForever) is called when the tour is skipped or finished.
// onNavigate(tab) opens a page in the app.
export default function AthleteTutorial({ initiallyHidden = false, onClose, onNavigate }) {
  const [stepIndex, setStepIndex] = useState(0)
  const [taskIndex, setTaskIndex] = useState(0)
  const [hideForever, setHideForever] = useState(initiallyHidden)
  const [minimized, setMinimized] = useState(false)
  const isPhone = useIsPhone()
  const nextButtonRef = useRef(null)

  const step = STEPS[stepIndex]
  const tasks = step.tasks || []
  const currentTask = tasks[taskIndex]
  const isFirst = stepIndex === 0
  const isLast = stepIndex === STEPS.length - 1
  const StepIcon = step.icon
  const where = step.tab && WHERE[step.tab] ? WHERE[step.tab][isPhone ? 'phone' : 'desktop'] : null
  const allTasksDone = tasks.length > 0 && taskIndex >= tasks.length

  const close = useCallback(() => onClose(hideForever), [onClose, hideForever])

  const goToStep = (index) => {
    setStepIndex(Math.max(0, Math.min(STEPS.length - 1, index)))
    setTaskIndex(0)
    setMinimized(false)
  }

  const goNext = () => (isLast ? close() : goToStep(stepIndex + 1))
  const goBack = () => goToStep(stepIndex - 1)

  // Open the page this step is about, once, when the step starts. People are
  // free to tap elsewhere afterwards without being pulled back.
  const navigateRef = useRef(onNavigate)
  useEffect(() => {
    navigateRef.current = onNavigate
  }, [onNavigate])

  useEffect(() => {
    const tab = STEPS[stepIndex].tab
    if (tab) navigateRef.current?.(tab)
  }, [stepIndex])

  useEffect(() => {
    if (!minimized) nextButtonRef.current?.focus({ preventScroll: true })
  }, [stepIndex, minimized])

  // Tick off a "tap this" task when the person taps the highlighted element.
  useEffect(() => {
    if (!currentTask?.click) return undefined

    let timer = 0
    const handleClick = (event) => {
      if (!(event.target instanceof Element) || !event.target.closest(currentTask.target)) return
      // Give the page a moment to react before moving the highlight.
      timer = window.setTimeout(() => setTaskIndex((index) => index + 1), 350)
    }

    document.addEventListener('click', handleClick, true)
    return () => {
      document.removeEventListener('click', handleClick, true)
      window.clearTimeout(timer)
    }
  }, [currentTask])

  useEffect(() => {
    function handleKey(event) {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [close])

  return (
    <>
      {!minimized && <Spotlight selector={currentTask?.target} isPhone={isPhone} />}

      {minimized ? (
        <button type="button" className="mat-tour-pill" onClick={() => setMinimized(false)}>
          <Compass size={18} aria-hidden="true" />
          <span>
            App tour · {stepIndex + 1} of {STEPS.length}
          </span>
          <ChevronUp size={18} aria-hidden="true" />
        </button>
      ) : (
        <div
          className="mat-tutorial"
          role="dialog"
          aria-modal="false"
          aria-labelledby="mat-tutorial-title"
          aria-describedby="mat-tutorial-intro"
        >
          <header className="mat-tutorial-top">
            <span className="mat-tutorial-counter">
              {stepIndex + 1} of {STEPS.length}
            </span>

            <div className="mat-tutorial-top-actions">
              <button
                type="button"
                className="mat-tutorial-icon-button"
                onClick={() => setMinimized(true)}
                aria-label="Shrink the tour"
                title="Shrink the tour"
              >
                <ChevronDown size={18} />
              </button>

              <button type="button" className="mat-tutorial-skip" onClick={close}>
                {isLast ? 'Close' : 'Skip tour'}
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className="mat-tutorial-body" key={step.id}>
            <div className="mat-tutorial-heading">
              <div className={`mat-tutorial-icon tone-${step.tone}`}>
                <StepIcon size={24} aria-hidden="true" />
              </div>

              <div>
                <span className="mat-tutorial-eyebrow">{step.eyebrow}</span>
                <h2 id="mat-tutorial-title">{step.title}</h2>
              </div>
            </div>

            <p id="mat-tutorial-intro" className="mat-tutorial-intro">
              {step.intro}
            </p>

            {tasks.length > 0 && (
              <ol className="mat-tutorial-tasks" aria-label="Try it">
                {tasks.map((task, index) => {
                  const state =
                    index < taskIndex ? 'done' : index === taskIndex ? 'current' : 'upcoming'
                  return (
                    <li key={task.text} className={state}>
                      <span className="mat-tutorial-task-mark" aria-hidden="true">
                        {state === 'done' ? <Check size={14} /> : index + 1}
                      </span>
                      <span>
                        {task.text}
                        {state === 'current' && task.click && (
                          <em className="mat-tutorial-try">
                            <MousePointerClick size={13} aria-hidden="true" /> Try it
                          </em>
                        )}
                      </span>
                    </li>
                  )
                })}
              </ol>
            )}

            {allTasksDone && (
              <p className="mat-tutorial-nice" role="status">
                <Check size={16} aria-hidden="true" /> Nice! Press Next when you’re ready.
              </p>
            )}

            {step.points && (
              <ul className="mat-tutorial-points">
                {step.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            )}

            {step.tip && (
              <p className="mat-tutorial-tip">
                <Lightbulb size={16} aria-hidden="true" />
                <span>{step.tip}</span>
              </p>
            )}

            {where && (
              <p className="mat-tutorial-where">
                <MapPin size={15} aria-hidden="true" />
                <span>
                  Next time, find it at <strong>{where}</strong>
                </span>
              </p>
            )}
          </div>

          <div className="mat-tutorial-dots" aria-hidden="true">
            {STEPS.map((item, index) => (
              <span key={item.id} className={index === stepIndex ? 'active' : ''} />
            ))}
          </div>

          <footer className="mat-tutorial-footer">
            <label className="mat-tutorial-hide">
              <input
                type="checkbox"
                checked={hideForever}
                onChange={(event) => setHideForever(event.target.checked)}
              />
              Don’t show this again
            </label>

            <div className="mat-tutorial-nav">
              <button
                type="button"
                className="mat-tutorial-back"
                onClick={goBack}
                disabled={isFirst}
                aria-label="Previous step"
              >
                <ArrowLeft size={18} />
              </button>

              <button
                ref={nextButtonRef}
                type="button"
                className="mat-tutorial-next"
                onClick={goNext}
              >
                {isFirst ? 'Start tour' : isLast ? 'Finish' : 'Next'}
                {!isLast && <ArrowRight size={18} aria-hidden="true" />}
              </button>
            </div>
          </footer>
        </div>
      )}
    </>
  )
}
