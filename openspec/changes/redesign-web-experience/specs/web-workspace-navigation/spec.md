# Spec Delta

## Purpose

Provide clear, role-aware navigation and reliable context while users move through authorized LeeTKOB classes, labs and task workflows.

## ADDED Requirements

### Requirement: Role-aware task navigation

Authenticated workspace navigation SHALL identify the current role and section, expose only the existing permitted destination set and provide a discoverable primary workflow for Student, TA and Administrator. Shared pages SHALL communicate when a role's view is read-only.

#### Scenario: An assigned TA opens their overview

- **WHEN** the TA accesses `/live/dashboard`
- **THEN** available class, review and release workflows are easy to locate, and the selected class and current role are identifiable

#### Scenario: An administrator views a lab

- **WHEN** an Administrator opens a permitted lab or review view
- **THEN** their read-only assessment context is apparent, without Student submission or TA mutation controls

### Requirement: Stable route and context transitions

Existing public and protected route URLs SHALL remain usable through direct navigation, refresh and browser history. Class, lab, submission and selected context SHALL remain understandable across related screens without introducing unauthorized cross-class references.

#### Scenario: A user follows a deep link

- **WHEN** a permitted user opens an existing class, lab or submission URL directly
- **THEN** the current screen and its permitted route back to the parent workflow are understandable and protected data remains scoped to the authenticated context

### Requirement: Safe session and access transitions

The redesigned shell SHALL preserve existing cache clearing, cancellation, cross-tab session changes and access-denial behavior. A change of account or access SHALL NOT render another user's protected content during transitional states.

#### Scenario: Another account signs in after logout

- **WHEN** one account logs out and another signs in on the same browser, including a second open tab
- **THEN** previous protected source, grades and review data are cleared and the new account sees only its own authorized role and context

#### Scenario: A user loses access to the current resource

- **WHEN** a protected refresh produces an existing access denial or not-found response
- **THEN** the workspace removes unavailable protected information and offers the existing safe recovery route instead of retaining a misleading authorized view
