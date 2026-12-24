package com.cpt202.appointment_system.Controllers;

import com.cpt202.appointment_system.intercepter.AuthenticationInterceptor.ManagerOnly;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.List;

import javax.servlet.http.HttpSession;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.cpt202.appointment_system.Common.Result;
import com.cpt202.appointment_system.Models.Appointment;
import com.cpt202.appointment_system.Models.Pet;
import com.cpt202.appointment_system.Models.User;
import com.cpt202.appointment_system.Repositories.AppointmentRepo;
import com.cpt202.appointment_system.Repositories.PetRepo;
import com.cpt202.appointment_system.Services.AppointmentService;
import com.cpt202.appointment_system.Services.PetService;
import com.cpt202.appointment_system.Services.UserService;

// @Controller
@Controller
@RequestMapping("/customer")
public class UserController {
    @Autowired private com.cpt202.appointment_system.Services.SessionService sessions;
    @Autowired private com.cpt202.appointment_system.Services.CatalogService catalog;
    @Autowired private com.cpt202.appointment_system.Services.NotificationService notifications;
    @Autowired private com.cpt202.appointment_system.Services.UploadService uploads;
    @GetMapping("/api/profile") @org.springframework.web.bind.annotation.ResponseBody
    public Result<?> profile(HttpSession session) { return Result.success(com.cpt202.appointment_system.Common.ApiViews.user(sessions.user(session)), "OK"); }
    @org.springframework.web.bind.annotation.PutMapping("/api/profile") @org.springframework.web.bind.annotation.ResponseBody
    public Result<?> profile(@RequestBody User input, HttpSession session) { return Result.success(catalog.profile(sessions.customer(session), input), "OK"); }
    @GetMapping("/api/notifications") @org.springframework.web.bind.annotation.ResponseBody
    public Result<?> notifications(HttpSession session, @RequestParam(required = false) Integer limit,
                                   @RequestParam(required = false) Long before) {
        User customer = sessions.customer(session);
        if (limit == null && before == null) return Result.success(notifications.list(customer), "OK");
        return Result.success(notifications.page(customer, limit == null ? 20 : limit, before), "OK");
    }
    @PostMapping("/api/notifications/{id}/read") @org.springframework.web.bind.annotation.ResponseBody
    public Result<?> read(@org.springframework.web.bind.annotation.PathVariable Long id, HttpSession session) { return Result.success(notifications.read(sessions.customer(session), id), "OK"); }
    @PostMapping("/api/uploads") @org.springframework.web.bind.annotation.ResponseBody
    public Result<?> upload(@RequestParam MultipartFile file, HttpSession session) { sessions.user(session); return Result.success(java.util.Map.of("imageURL", uploads.save(file)), "OK"); }


    @Autowired
    private UserService userService;

    @Autowired
    private PetService petService;

    @Autowired
    private AppointmentRepo appointmentRepo;
    

   


    /*
     * Manager Part
     * This is a part to fullfill all the functions of manager.
     */

    // Manager can view all of customers
    @ManagerOnly
    @GetMapping("/manager/customerList")
    public String ViewCustomerList_M(Model model) {
        List<User> users = userService.listAllCustomers_M();
        model.addAttribute("users", users);
        return "MaintainUser";
    }

    // // No.i: Manager can search customer by name
    // @GetMapping("/manager/customerList/search")
    // public Result<?> getCustomerByName(@RequestParam String username) {
    //     return userService.searchCustomerByName_M(username);
    // }

    // Manager can view customer detail
    @ManagerOnly
    @GetMapping("/manager/customerList/view")
    @ResponseBody
    public Result<?> viewCustomer(@RequestParam Integer uid) {
        return userService.viewOneCustomer_M(uid);
    }

    // // Manager can delete customer by id
    // @PostMapping("/manager/customerList/delete")
    // public String deleteUser(@RequestParam("uid") Integer uid) {
    // userService.deleteUserById(uid);
    // return "redirect:/appointment-system/manager/customerList";
    // }

    

    // @GetMapping("/manager")
    // public String manager() {
    //     return "manager";
    // }

    // @PostMapping("/manager")
    // public String manager(@RequestParam("username") String username, @RequestParam("password") String password,
    //         Model model) {
    //     if (username.equals("manager") && password.equals("123456")) {
    //         return "redirect:/appointment-system/manager/customerList";
    //     } else {
    //         model.addAttribute("msg", "Wrong username or password!");
    //         return "manager";
    //     }
    // }

    /*
     * Customer Part
     * This is a part to fullfill all the functions of customer.
     */

    // TODO : Number
    // ZYH PBI NO.i Customer can search a groomer by name
    @GetMapping("/groomerList/search")
    @ResponseBody
    public Result<?> getGroomerByName(@RequestParam String username) {
        return userService.searchGroomerByName_C(username);
    }


    // ZYH PBI NO.iii Customer can edit his/her profile
    @PostMapping("/profile/edit")
    @ResponseBody
    public Result<?> editProfile(@RequestBody User user) {
        return Result.success(catalog.profile(sessions.current(), user), "OK");
    }





    
    @GetMapping("/profile")
    public String getProfilePage(Model model, HttpSession session){
        User user = sessions.customer(session);
        
        List<Appointment> appointmentList = appointmentRepo.findByUser(user);

        model.addAttribute("appList", appointmentList);
        model.addAttribute("appointment", new Appointment());
        return "PersonalPage";
    }

    
    @PostMapping("/profile/search")
    public String appointmentSearchByPetname(Model model, @RequestParam("SearchKey") String keyword, HttpSession session) {
        User user = sessions.customer(session);
        Integer uid = user.getUid();
        List<Appointment> appointmentList = appointmentRepo.findByUid(uid);
        List<Appointment> resultList = new ArrayList<>();
        for (Appointment appointment : appointmentList){
            if (appointment.getPet().getName().toLowerCase().contains(keyword.toLowerCase())){
                resultList.add(appointment);
            }
        }

        model.addAttribute("appList", resultList);
        model.addAttribute("appointment", new Appointment());
        return "PersonalPage";
    }


    @PostMapping("/profile/cancel")
    public String cancelAppointment(@RequestParam("aid") Integer aid) {

        userService.cancelOwnAppointment(aid);
        return "redirect:/customer/profile";
    }


    @GetMapping("/profile/account")
    public String getAccountPage(Model model, HttpSession session){
        User user = sessions.customer(session);

        model.addAttribute("user", user);
        model.addAttribute("newUser", new User());
        return "MyAccount";
    }


    @PostMapping("/profile/account/edit")
    public String modifyAccount(HttpSession session, @ModelAttribute("newUser") User user, Model model, MultipartFile file){

        User actor = sessions.customer(session);
        if (actor.getFirebaseUid() != null)
            throw new com.cpt202.appointment_system.Common.ApiException(403, "Tài khoản Firebase cần cập nhật qua Firebase.");
        boolean changingPassword = user.getPassword() != null && !user.getPassword().isBlank();
        if (userService.editAccount_C(file, user) == 0) {
            if (changingPassword) {
                session.invalidate();
                return "redirect:/appointment-system";
            }
            session.setAttribute("user", user.getUsername());
        }
        return "redirect:/customer/profile/account";

    }

    


}
