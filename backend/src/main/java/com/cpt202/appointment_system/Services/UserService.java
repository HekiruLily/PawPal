package com.cpt202.appointment_system.Services;

import java.sql.Timestamp;
import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.mapping.AccessOptions.GetOptions;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;

import com.cpt202.appointment_system.Common.Result;
import com.cpt202.appointment_system.Models.Appointment;
import com.cpt202.appointment_system.Models.Groomer;
import com.cpt202.appointment_system.Models.Pet;
import com.cpt202.appointment_system.Models.User;
import com.cpt202.appointment_system.Common.UserTool;
import com.cpt202.appointment_system.Repositories.AppointmentRepo;
import com.cpt202.appointment_system.Repositories.GroomerRepo;
import com.cpt202.appointment_system.Repositories.PetRepo;
import com.cpt202.appointment_system.Repositories.UserRepo;
import com.cpt202.appointment_system.Utils.FileUploadUtil;

@Service
public class UserService {
    @Autowired private BookingService booking;
    @Autowired private SessionService sessions;
    @Autowired private LoginService login;
    @Autowired private UploadService uploads;
    public void cancelOwnAppointment(Integer aid) {
        Appointment a = appointmentRepo.findByAid(aid);
        if (a == null) throw new com.cpt202.appointment_system.Common.ApiException(404, "Không tìm thấy lịch.");
        booking.cancel(sessions.current(), aid, a.getVersion());
    }


    @Autowired
    private UserRepo userRepo;

    @Autowired
    private AppointmentRepo appointmentRepo;

    @Autowired
    private PetRepo petRepo;

    @Autowired
    private GroomerRepo groomerRepo;

    // CYZ
    public List<User> listAllCustomers_M() {
        return userRepo.findByType(0).stream().filter(user -> user.getArchivedAt() == null).toList();
    }

    // CYZ
    // I think it might have a better way to do it.
    // However, right now I do not know how to join many tables using Jpa.
    public Result<?> viewOneCustomer_M(Integer uid) {
        User user = userRepo.findByUid(uid);

        if (user != null && Integer.valueOf(0).equals(user.getType())) {
            List<Appointment> al = appointmentRepo.findByUser(user);
            List<Pet> pl = petRepo.findByUser(user);
            UserTool ut = new UserTool(user, al, pl);
            return Result.success(ut, "Find All Info About This Customer!");
        }

        throw new com.cpt202.appointment_system.Common.ApiException(404, "Không tìm thấy khách hàng.");

    }

    // CYZ
    public List<User> searchCustomerByName_M(String username) {
        return listAllCustomers_M().stream().filter(user -> ManagerCustomerService.matches(user, username)).toList();
    }

    
    // ZYH PBI NO.i Customer can view only his appointments' details
    public Result<?> getAppointmentDetail_C(@RequestParam Appointment appointment, User user) {
        List<Appointment> appointment1 = appointmentRepo.findByUser(user);
        if(appointment1 != null) return Result.success(appointment1, "Find Matching Appointment!");
        return Result.error("-1", "No Matching Appointment Found.");
    }

    
    // ZYH PBI NO.ii Customer can search a groomer by name
    public Result<?> searchGroomerByName_C(String name) {
        List<Groomer> groomerList = groomerRepo.findByNameContaining(name);
        if(!groomerList.isEmpty()) return Result.success(groomerList, "Find Matching Groomer!");
        return Result.error("-1", "No Matching Groomer Found.");
    }


    // ZYH PBI NO.iii Customer can view all his pets
    public Result<?> listAllPets_C(Integer uid) {
        User user = userRepo.findByUid(uid);
        List<Pet> petList = petRepo.findByUser(user);
        if(!petList.isEmpty()) return Result.success(petList, "Find Matching Pet!");
        return Result.error("-1", "No Matching Pet Found.");
    }

    // ZYH PBI NO.iv Customer can view his profile
    public Result<?> viewProfile_C(Integer uid) {
        User user = userRepo.findByUid(uid);
        if(user != null) return Result.success(user, "Here is your profile!");
        return Result.error("-1", "No Matching User Found.");
    }

    // ZYH PBI NO.v Customer can edit his profile
    // This method roughly overwrites the original object 
    // by creating a new user object. 
    // Optimization may be required.
    @org.springframework.transaction.annotation.Transactional
    public Result<?> editProfile_C(User user) {
        User user1 = userRepo.lockByUid(user.getUid()).orElse(null);
        if(user1 != null) {
            user1.setUsername(user.getUsername());
            if (user.getPassword() != null && !user.getPassword().isBlank()) user1.setPassword(login.hash(user.getPassword()));
            user1.setPhoneNumber(user.getPhoneNumber());
            user1.setEmail(user.getEmail());
            user1.setImageURL(user.getImageURL());
            user1.setGender(user.getGender());
            userRepo.save(user1);
            return Result.success(user1, "Edit Successfully!");
        }
        return Result.error("-1", "No Matching User Found.");
    }

    public void updateUser(User user) {
        userRepo.save(user);
    }

    public void deleteUserById(Integer uid) {
        userRepo.deleteByUid(uid);
    }



    @org.springframework.transaction.annotation.Transactional
    public Integer editAccount_C(MultipartFile file, User user) {
        String imagePath = file == null || file.isEmpty() ? "0" : uploads.save(file);
        if (imagePath.equals("-2")) return 2;
        if (imagePath.equals("-3")) return 3;
        User account = userRepo.lockByUid(sessions.current().getUid())
                .orElseThrow(() -> new com.cpt202.appointment_system.Common.ApiException(404, "Không tìm thấy khách hàng."));
        if (user.getUsername() != null && !user.getUsername().isBlank()) account.setUsername(user.getUsername());
        if (user.getEmail() != null && !user.getEmail().isBlank()) account.setEmail(user.getEmail());
        if (user.getPassword() != null && !user.getPassword().isBlank()) account.setPassword(login.hash(user.getPassword()));
        if (user.getPhoneNumber() != null && !user.getPhoneNumber().isBlank()) account.setPhoneNumber(user.getPhoneNumber());
        if (!imagePath.equals("0") && !imagePath.equals("-1")) account.setImageURL(imagePath);
        return 0;

    }

}
