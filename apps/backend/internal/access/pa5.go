package access

import (
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
)

const (
	PA5LoadStudentCount = 80
	PA5LoadClassID      = "24cf4bd5-aab4-4a3e-af1e-97038f1b0100"
	PA5WalkthroughID    = "24cf4bd5-aab4-4a3e-af1e-97038f1b0101"
	PA5ObserverID       = "24cf4bd5-aab4-4a3e-af1e-97038f1b0105"
	pa5Domain           = "@pa5.leetkob.test"
	pa5PasswordBytes    = 32
)

// ErrPA5DirectoryConflict reports preexisting rows that disagree with this directory.
var ErrPA5DirectoryConflict = errors.New("existing PA5 directory differs from the private access file or expected roster")

type PA5Login struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type PA5ClassAccess struct {
	ClassID  string     `json:"classId"`
	TA       PA5Login   `json:"ta"`
	Students []PA5Login `json:"students"`
}

// PA5AccessFile is the private handoff for the load test, walkthrough, and
// telemetry observer. The load runner consumes only the Load object.
type PA5AccessFile struct {
	Load struct {
		PA5ClassAccess
		Observer PA5Login `json:"observer"`
	} `json:"load"`
	Walkthrough PA5ClassAccess `json:"walkthrough"`
	ObserverID  string         `json:"observerId"`
}

func GeneratePA5Access() PA5AccessFile {
	var file PA5AccessFile
	file.Load.PA5ClassAccess = generatePA5ClassAccess(PA5LoadClassID, "load", PA5LoadStudentCount)
	file.Load.Observer = generatePA5Login("observer")
	file.Walkthrough = generatePA5ClassAccess(PA5WalkthroughID, "walkthrough", 2)
	file.ObserverID = PA5ObserverID
	return file
}

func generatePA5ClassAccess(classID, purpose string, students int) PA5ClassAccess {
	result := PA5ClassAccess{
		ClassID:  classID,
		TA:       generatePA5Login(purpose + "-ta"),
		Students: make([]PA5Login, students),
	}
	for i := range result.Students {
		result.Students[i] = generatePA5Login(fmt.Sprintf("%s-student-%02d", purpose, i+1))
	}
	return result
}

func generatePA5Login(localPart string) PA5Login {
	var random [pa5PasswordBytes]byte
	rand.Read(random[:])
	return PA5Login{Email: localPart + pa5Domain, Password: base64.RawURLEncoding.EncodeToString(random[:])}
}

// BuildPA5Plan accepts only the fixed PA5 directory, even if the file was edited.
func BuildPA5Plan(file PA5AccessFile) (Plan, error) {
	if file.Load.ClassID != PA5LoadClassID || file.Walkthrough.ClassID != PA5WalkthroughID ||
		file.ObserverID != PA5ObserverID || len(file.Load.Students) != PA5LoadStudentCount || len(file.Walkthrough.Students) != 2 {
		return Plan{}, fmt.Errorf("%w: unexpected PA5 directory IDs or cohort size", ErrInvalid)
	}
	plan := Plan{Classes: []Class{{ID: PA5LoadClassID, Name: "PA5 Load Test"}, {ID: PA5WalkthroughID, Name: "PA5 Walkthrough"}}}
	passwords := make(map[string]struct{})
	add := func(login PA5Login, id, localPart, name, role, classID string) error {
		random, err := base64.RawURLEncoding.Strict().DecodeString(login.Password)
		if login.Email != localPart+pa5Domain || err != nil || len(random) != pa5PasswordBytes ||
			len(login.Password) != base64.RawURLEncoding.EncodedLen(pa5PasswordBytes) {
			return fmt.Errorf("%w: invalid PA5 account %s", ErrInvalid, localPart)
		}
		if _, duplicate := passwords[login.Password]; duplicate {
			return fmt.Errorf("%w: duplicate PA5 account password", ErrInvalid)
		}
		passwords[login.Password] = struct{}{}
		plan.Accounts = append(plan.Accounts, Account{
			ID: id, Email: login.Email, DisplayName: name, Role: role, Password: login.Password,
		})
		if classID != "" {
			plan.Memberships = append(plan.Memberships, Membership{UserID: id, ClassID: classID})
		}
		return nil
	}
	for _, cohort := range []struct {
		credentials PA5ClassAccess
		purpose     string
		name        string
		firstID     int
	}{
		{file.Load.PA5ClassAccess, "load", "PA5 Load", 0x200},
		{file.Walkthrough, "walkthrough", "PA5 Walkthrough", 0x300},
	} {
		if err := add(cohort.credentials.TA, pa5CohortID(cohort.firstID), cohort.purpose+"-ta", cohort.name+" TA", RoleTA, cohort.credentials.ClassID); err != nil {
			return Plan{}, err
		}
		for i, student := range cohort.credentials.Students {
			number := i + 1
			if err := add(student, pa5CohortID(cohort.firstID+number), fmt.Sprintf("%s-student-%02d", cohort.purpose, number),
				fmt.Sprintf("%s Student %02d", cohort.name, number), RoleStudent, cohort.credentials.ClassID); err != nil {
				return Plan{}, err
			}
		}
	}
	if err := add(file.Load.Observer, PA5ObserverID, "observer", "PA5 Telemetry Observer", RoleStudent, ""); err != nil {
		return Plan{}, err
	}
	return plan, nil
}

func pa5CohortID(number int) string {
	return fmt.Sprintf("24cf4bd5-aab4-4a3e-af1e-97038f1b%04x", number)
}
