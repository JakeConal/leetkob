# Spec Delta

## Purpose

Make the public entry and account acquisition experience clear and coherent while preserving the existing verified identity and invitation contracts.

## ADDED Requirements

### Requirement: Truthful product entry

The public home page SHALL communicate the existing coding, constraint review and grade release workflow and provide clear navigation to the lab catalog and sign-in. Demonstration material SHALL be identified as such and SHALL NOT imply unsupported product capabilities or live assessment results.

#### Scenario: A first-time visitor opens the home page

- **WHEN** a signed-out visitor opens `/`
- **THEN** the visitor understands what LeeTKOB does, can find the supported next action and is not shown protected assessment data

### Requirement: Discoverable lab catalog

The catalog SHALL present the existing available labs, role-appropriate links and query states with clear browsing hierarchy. It SHALL preserve the existing visibility and ownership rules and shall not manufacture availability, scores or enrollment status.

#### Scenario: The catalog is empty or unavailable

- **WHEN** the current lab catalog is empty or the permitted read fails
- **THEN** the appropriate no-data or failure state is distinguishable and the available recovery or navigation action is shown

### Requirement: Consistent account entry and recovery

Sign-in, registration, verification and invitation acceptance SHALL use the same comprehensible form and error interaction language while preserving their current validation, identity and replay boundaries. Verification and invitation tokens SHALL continue to be handled through their existing fragment and request flow, without new exposure.

#### Scenario: Registration is submitted

- **WHEN** a visitor submits a syntactically valid registration request
- **THEN** the response uses the existing accepted-state behavior without revealing whether an account already exists

#### Scenario: An invitation is opened

- **WHEN** a visitor follows an invitation link
- **THEN** the interface presents the appropriate sign-in or explicit join step and does not enroll the visitor simply by viewing the page

#### Scenario: A verification link is incomplete

- **WHEN** verification or invitation information is missing or unusable
- **THEN** the page offers a truthful recovery action and does not render the token or invent successful verification
